$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$profile = 'chillswitch'
$functionName = 'chillswitch-checkins'
$roleName = 'ChillSwitchCheckInsExecutionRole'
$policyName = 'ChillSwitchCheckInsRuntimePolicy'
$tableName = 'CheckIns'
$weatherScheduleName = 'chillswitch-weather-hourly'
$weatherSchedulerRoleName = 'ChillSwitchWeatherSchedulerRole'
$statePath = Join-Path $PSScriptRoot 'deployment-info.json'
$awsPath = Join-Path $env:LOCALAPPDATA 'Programs\Amazon\AWSCLIV2\aws.exe'

if (-not (Test-Path $statePath)) {
  throw 'Deployment state was not found. No API routes were removed.'
}

if (-not (Test-Path $awsPath)) {
  throw 'AWS CLI v2 was not found. No API routes were removed.'
}

$state = Get-Content -Path $statePath -Raw | ConvertFrom-Json

function Invoke-Aws {
  param([string[]]$Arguments)

  $previousPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & $awsPath @Arguments 2>&1
    $exitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previousPreference
  }

  if ($exitCode -ne 0) {
    throw "AWS CLI command failed: $($output -join [Environment]::NewLine)"
  }

  return ($output | Out-String).Trim()
}

$identity = Invoke-Aws @(
  'sts', 'get-caller-identity',
  '--profile', $profile,
  '--query', 'Account',
  '--output', 'text'
)

if ($identity -ne $state.AccountId -or $state.Region -ne 'ap-south-1') {
  throw 'The active AWS account or saved region does not match this deployment. No API routes were removed.'
}

$confirmation = Read-Host 'Type REMOVE WEATHER PIPELINE to stop hourly weather sync, REMOVE SIMULATION ROUTE to remove only /simulation, or REMOVE RECOMMENDATION ROUTES to remove all recommendation routes'
if (
  $confirmation -notin @(
    'REMOVE WEATHER PIPELINE',
    'REMOVE SIMULATION ROUTE',
    'REMOVE RECOMMENDATION ROUTES'
  )
) {
  Write-Output 'No API routes were removed.'
  exit 0
}

$removeRecommendationRoutes = $confirmation -eq 'REMOVE RECOMMENDATION ROUTES'
$removeWeatherPipeline = $confirmation -eq 'REMOVE WEATHER PIPELINE'
$routeKeys = @('POST /simulation')
$permissions = @(
  @{
    StateProperty = 'SimulationPermissionCreated'
    StatementId = 'AllowChillSwitchApiGatewayPostSimulation'
  }
)

if ($removeRecommendationRoutes) {
  $routeKeys = @('GET /recommend', 'GET /state', 'POST /simulation')
  $permissions = @(
    @{
      StateProperty = 'RecommendPermissionCreated'
      StatementId = 'AllowChillSwitchApiGatewayGetRecommend'
    },
    @{
      StateProperty = 'StatePermissionCreated'
      StatementId = 'AllowChillSwitchApiGatewayGetState'
    },
    @{
      StateProperty = 'SimulationPermissionCreated'
      StatementId = 'AllowChillSwitchApiGatewayPostSimulation'
    }
  )
}

if ($removeWeatherPipeline) {
  $weatherSchedules = Invoke-Aws @(
    'scheduler', 'list-schedules',
    '--name-prefix', $weatherScheduleName,
    '--profile', $profile,
    '--region', $state.Region,
    '--query', 'Schedules[].Name',
    '--output', 'json'
  ) | ConvertFrom-Json

  if ($weatherSchedules -contains $weatherScheduleName) {
    $schedule = Invoke-Aws @(
      'scheduler', 'get-schedule',
      '--name', $weatherScheduleName,
      '--group-name', 'default',
      '--profile', $profile,
      '--region', $state.Region,
      '--output', 'json'
    ) | ConvertFrom-Json
    $expectedLambdaArn = Invoke-Aws @(
      'lambda', 'get-function',
      '--function-name', $functionName,
      '--profile', $profile,
      '--region', $state.Region,
      '--query', 'Configuration.FunctionArn',
      '--output', 'text'
    )
    $savedRoleArnProperty = $state.PSObject.Properties['WeatherSchedulerRoleArn']

    if (
      $schedule.Target.Arn -ne $expectedLambdaArn -or
      (
        $null -ne $savedRoleArnProperty -and
        $schedule.Target.RoleArn -ne $savedRoleArnProperty.Value
      )
    ) {
      throw 'The weather schedule target does not match the recorded ChillSwitch resources. No weather resources were removed.'
    }

    Invoke-Aws @(
      'scheduler', 'delete-schedule',
      '--name', $weatherScheduleName,
      '--group-name', 'default',
      '--profile', $profile,
      '--region', $state.Region
    ) | Out-Null
    Write-Output "Removed EventBridge Scheduler schedule $weatherScheduleName."
  }

  $weatherRoleCreatedProperty =
    $state.PSObject.Properties['WeatherSchedulerRoleCreated']
  if ($null -ne $weatherRoleCreatedProperty -and $weatherRoleCreatedProperty.Value) {
    $rolePolicies = Invoke-Aws @(
      'iam', 'list-role-policies',
      '--role-name', $weatherSchedulerRoleName,
      '--profile', $profile,
      '--query', 'PolicyNames',
      '--output', 'json'
    ) | ConvertFrom-Json

    if ($rolePolicies -contains 'ChillSwitchWeatherSchedulerInvokePolicy') {
      Invoke-Aws @(
        'iam', 'delete-role-policy',
        '--role-name', $weatherSchedulerRoleName,
        '--policy-name', 'ChillSwitchWeatherSchedulerInvokePolicy',
        '--profile', $profile
      ) | Out-Null
    }

    Invoke-Aws @(
      'iam', 'delete-role',
      '--role-name', $weatherSchedulerRoleName,
      '--profile', $profile
    ) | Out-Null
    $state.WeatherSchedulerRoleCreated = $false
    $state.WeatherSchedulerRoleArn = $null
    Write-Output "Removed scheduler execution role $weatherSchedulerRoleName."
  }

  $state.WeatherScheduleCreated = $false
  $state | ConvertTo-Json -Depth 8 |
    Set-Content -Path $statePath -Encoding utf8
}

if (-not $removeWeatherPipeline -and $state.ApiId) {
  $routes = Invoke-Aws @(
    'apigatewayv2', 'get-routes',
    '--api-id', $state.ApiId,
    '--profile', $profile,
    '--region', $state.Region,
    '--output', 'json'
  ) | ConvertFrom-Json

  foreach ($routeKey in $routeKeys) {
    $route = @($routes.Items | Where-Object { $_.RouteKey -eq $routeKey })

    if ($route.Count -gt 0) {
      if ($route[0].Target -ne "integrations/$($state.IntegrationId)") {
        throw "Route $routeKey is attached to an unexpected integration. It was not removed."
      }

      Invoke-Aws @(
        'apigatewayv2', 'delete-route',
        '--api-id', $state.ApiId,
        '--route-id', $route[0].RouteId,
        '--profile', $profile,
        '--region', $state.Region
      ) | Out-Null
      Write-Output "Removed API route $routeKey."
    }
  }
}

if (-not $removeWeatherPipeline) {
  foreach ($permission in $permissions) {
    $permissionState = $state.PSObject.Properties[$permission.StateProperty]

    if ($null -eq $permissionState -or -not $permissionState.Value) {
      continue
    }

    Invoke-Aws @(
      'lambda', 'remove-permission',
      '--function-name', $functionName,
      '--statement-id', $permission.StatementId,
      '--profile', $profile,
      '--region', $state.Region
    ) | Out-Null
    Write-Output "Removed Lambda permission $($permission.StatementId)."
    $state.$($permission.StateProperty) = $false
  }

  $state.SimulationRouteCreated = $false
}

if ($removeRecommendationRoutes) {
  $tableArn = "arn:aws:dynamodb:$($state.Region):${identity}:table/$tableName"
  $logsArn = "arn:aws:logs:$($state.Region):${identity}:log-group:/aws/lambda/${functionName}:*"
  $runtimePolicy = @{
    Version = '2012-10-17'
    Statement = @(
      @{
        Effect = 'Allow'
        Action = @('dynamodb:PutItem', 'dynamodb:Query')
        Resource = $tableArn
      },
      @{
        Effect = 'Allow'
        Action = @('logs:CreateLogStream', 'logs:PutLogEvents')
        Resource = $logsArn
      }
    )
  }
  $policyPath = Join-Path $env:TEMP (
    'chillswitch-runtime-policy-' + [guid]::NewGuid().ToString('N') + '.json'
  )
  $policyJson = $runtimePolicy | ConvertTo-Json -Depth 8 -Compress
  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($policyPath, $policyJson, $encoding)

  try {
    Invoke-Aws @(
      'iam', 'put-role-policy',
      '--role-name', $roleName,
      '--policy-name', $policyName,
      '--policy-document', "file://$policyPath",
      '--profile', $profile
    ) | Out-Null
  } finally {
    if (Test-Path $policyPath) {
      Remove-Item -LiteralPath $policyPath -Force
    }
  }

  $state.RecommendRouteCreated = $false
  $state.StateRouteCreated = $false
}

$state | ConvertTo-Json -Depth 8 |
  Set-Content -Path $statePath -Encoding utf8

if ($removeRecommendationRoutes) {
  Write-Output 'Removed recommendation and simulation routes plus GetItem permission. Check-in routes and shared resources remain.'
} elseif ($removeWeatherPipeline) {
  Write-Output 'Stopped hourly weather sync. The shared Lambda, table, API, and stored last snapshot remain.'
} else {
  Write-Output 'Removed only the simulation route and its Lambda permission. Recommendation and check-in routes remain.'
}
