$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$profile = 'chillswitch'
$functionName = 'chillswitch-checkins'
$roleName = 'ChillSwitchCheckInsExecutionRole'
$policyName = 'ChillSwitchCheckInsRuntimePolicy'
$tableName = 'CheckIns'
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

$confirmation = Read-Host 'Type REMOVE SIMULATION ROUTE to remove only /simulation, or REMOVE RECOMMENDATION ROUTES to remove all recommendation routes'
if ($confirmation -notin @('REMOVE SIMULATION ROUTE', 'REMOVE RECOMMENDATION ROUTES')) {
  Write-Output 'No API routes were removed.'
  exit 0
}

$removeRecommendationRoutes = $confirmation -eq 'REMOVE RECOMMENDATION ROUTES'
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

if ($state.ApiId) {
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
} else {
  Write-Output 'Removed only the simulation route and its Lambda permission. Recommendation and check-in routes remain.'
}
