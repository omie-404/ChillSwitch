param(
  [switch]$IncludeWeatherPipeline
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$profile = 'chillswitch'
$region = 'ap-south-1'
$tableName = 'CheckIns'
$functionName = 'chillswitch-checkins'
$apiName = 'chillswitch-checkins-api'
$roleName = 'ChillSwitchCheckInsExecutionRole'
$policyName = 'ChillSwitchCheckInsRuntimePolicy'
$weatherScheduleName = 'chillswitch-weather-hourly'
$weatherSchedulerRoleName = 'ChillSwitchWeatherSchedulerRole'
$lambdaLogGroup = "/aws/lambda/$functionName"
$statePath = Join-Path $PSScriptRoot 'deployment-info.json'
$buildPath = Join-Path $PSScriptRoot '.build'
$zipPath = Join-Path $buildPath 'chillswitch-checkins.zip'
$projectRoot = Split-Path -Parent $PSScriptRoot
$awsPath = Join-Path $env:LOCALAPPDATA 'Programs\Amazon\AWSCLIV2\aws.exe'

if (-not (Test-Path $awsPath)) {
  throw 'AWS CLI v2 was not found in its standard Windows installation path.'
}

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

function Save-State {
  $script:state | ConvertTo-Json -Depth 8 |
    Set-Content -Path $statePath -Encoding utf8
}

function Write-CliJson {
  param(
    [string]$Name,
    [object]$Value
  )

  $path = Join-Path $buildPath $Name
  $json = $Value | ConvertTo-Json -Depth 8 -Compress
  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($path, $json, $encoding)
  return "file://$path"
}

function Test-TableSchema {
  $description = Invoke-Aws @(
    'dynamodb', 'describe-table',
    '--table-name', $tableName,
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | ConvertFrom-Json

  $keys = @{}
  foreach ($key in $description.Table.KeySchema) {
    $keys[$key.KeyType] = $key.AttributeName
  }

  if (
    $keys.HASH -ne 'placeId' -or
    $keys.RANGE -ne 'reportKey'
  ) {
    throw "The existing $tableName table does not use placeId/reportKey keys. Nothing was changed."
  }

  $attributes = @($description.Table.AttributeDefinitions.AttributeName)
  if (
    $attributes -notcontains 'placeId' -or
    $attributes -notcontains 'reportKey'
  ) {
    throw "The existing $tableName table is missing a required key definition. Nothing was changed."
  }

  $ttl = Invoke-Aws @(
    'dynamodb', 'describe-time-to-live',
    '--table-name', $tableName,
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | ConvertFrom-Json

  if (
    $ttl.TimeToLiveDescription.TimeToLiveStatus -eq 'ENABLED' -and
    $ttl.TimeToLiveDescription.AttributeName -eq 'expiresAt'
  ) {
    return
  }

  if ($ttl.TimeToLiveDescription.TimeToLiveStatus -in @('ENABLING', 'DISABLING')) {
    throw 'The existing table TTL is changing. Wait for it to finish, then rerun deployment.'
  }

  Invoke-Aws @(
    'dynamodb', 'update-time-to-live',
    '--table-name', $tableName,
    '--time-to-live-specification', 'Enabled=true,AttributeName=expiresAt',
    '--profile', $profile,
    '--region', $region
  ) | Out-Null
}

$identity = Invoke-Aws @(
  'sts', 'get-caller-identity',
  '--profile', $profile,
  '--output', 'json'
) | ConvertFrom-Json

if (Test-Path $statePath) {
  $savedState = Get-Content -Path $statePath -Raw | ConvertFrom-Json
  $script:state = [ordered]@{}

  foreach ($property in $savedState.PSObject.Properties) {
    $script:state[$property.Name] = $property.Value
  }

  if (
    $script:state.AccountId -ne $identity.Account -or
    $script:state.Region -ne $region -or
    $script:state.TableName -ne $tableName
  ) {
    throw 'The saved deployment state belongs to another account, region, or table. Nothing was changed.'
  }
} else {
  $script:state = [ordered]@{
    AccountId = $identity.Account
    Region = $region
    ApiId = $null
    ApiCreated = $false
    IntegrationId = $null
    IntegrationCreated = $false
    GetRouteCreated = $false
    PostRouteCreated = $false
    RecommendRouteCreated = $false
    StateRouteCreated = $false
    SimulationRouteCreated = $false
    StageCreated = $false
    GetPermissionCreated = $false
    PostPermissionCreated = $false
    RecommendPermissionCreated = $false
    StatePermissionCreated = $false
    SimulationPermissionCreated = $false
    WeatherScheduleCreated = $false
    WeatherSchedulerRoleCreated = $false
    WeatherSchedulerRoleArn = $null
    LambdaCreated = $false
    LambdaLogGroupCreated = $false
    RoleCreated = $false
    RolePolicyCreated = $false
    TableName = $tableName
    TableCreated = $false
  }
  Save-State
}

$stateDefaults = @{
  ApiId = $null
  ApiCreated = $false
  IntegrationId = $null
  IntegrationCreated = $false
  GetRouteCreated = $false
  PostRouteCreated = $false
  RecommendRouteCreated = $false
  StateRouteCreated = $false
  SimulationRouteCreated = $false
  StageCreated = $false
  GetPermissionCreated = $false
  PostPermissionCreated = $false
  RecommendPermissionCreated = $false
  StatePermissionCreated = $false
  SimulationPermissionCreated = $false
  WeatherScheduleCreated = $false
  WeatherSchedulerRoleCreated = $false
  WeatherSchedulerRoleArn = $null
  LambdaCreated = $false
  LambdaLogGroupCreated = $false
  RoleCreated = $false
  RolePolicyCreated = $false
  TableCreated = $false
}

foreach ($key in $stateDefaults.Keys) {
  if (-not $script:state.Contains($key)) {
    $script:state[$key] = $stateDefaults[$key]
  }
}
Save-State

$callerRegion = Invoke-Aws @(
  'ec2', 'describe-regions',
  '--region', $region,
  '--region-names', $region,
  '--profile', $profile,
  '--query', 'Regions[0].OptInStatus',
  '--output', 'text'
)

if ($callerRegion -notin @('opt-in-not-required', 'opted-in')) {
  throw "AWS region $region is not enabled for this account."
}

$tableNames = Invoke-Aws @(
  'dynamodb', 'list-tables',
  '--profile', $profile,
  '--region', $region,
  '--output', 'json'
) | ConvertFrom-Json

$tableExists = $tableNames.TableNames -contains $tableName
if ($tableExists) {
  Test-TableSchema
}

$roles = Invoke-Aws @(
  'iam', 'list-roles',
  '--profile', $profile,
  '--query', "Roles[?RoleName=='$roleName'].RoleName",
  '--output', 'json'
) | ConvertFrom-Json
$weatherSchedulerRoles = @()
$weatherSchedules = @()
if ($IncludeWeatherPipeline) {
  $weatherSchedulerRoles = Invoke-Aws @(
    'iam', 'list-roles',
    '--profile', $profile,
    '--query', "Roles[?RoleName=='$weatherSchedulerRoleName'].RoleName",
    '--output', 'json'
  ) | ConvertFrom-Json
  $weatherSchedules = Invoke-Aws @(
    'scheduler', 'list-schedules',
    '--name-prefix', $weatherScheduleName,
    '--profile', $profile,
    '--region', $region,
    '--query', 'Schedules[].Name',
    '--output', 'json'
  ) | ConvertFrom-Json
}

$functions = Invoke-Aws @(
  'lambda', 'list-functions',
  '--profile', $profile,
  '--region', $region,
  '--query', "Functions[?FunctionName=='$functionName'].FunctionName",
  '--output', 'json'
) | ConvertFrom-Json

$apis = Invoke-Aws @(
  'apigatewayv2', 'get-apis',
  '--profile', $profile,
  '--region', $region,
  '--query', "Items[?Name=='$apiName'].ApiId",
  '--output', 'json'
) | ConvertFrom-Json

$logGroups = Invoke-Aws @(
  'logs', 'describe-log-groups',
  '--profile', $profile,
  '--region', $region,
  '--log-group-name-prefix', $lambdaLogGroup,
  '--query', 'logGroups[].logGroupName',
  '--output', 'json'
) | ConvertFrom-Json

if ($roles.Count -gt 0 -and -not $script:state.RoleCreated) {
  throw 'The execution role name is already in use. Nothing was created; inspect the matching AWS role before continuing.'
}

if (
  $weatherSchedulerRoles.Count -gt 0 -and
  -not $script:state.WeatherSchedulerRoleCreated
) {
  throw 'The weather scheduler role name is already in use. Nothing was changed; inspect the matching AWS role before continuing.'
}

if (
  @($weatherSchedules) -contains $weatherScheduleName -and
  -not $script:state.WeatherScheduleCreated
) {
  throw 'The weather schedule name is already in use. Nothing was changed; inspect the matching AWS schedule before continuing.'
}

if ($functions.Count -gt 0 -and -not $script:state.LambdaCreated) {
  throw 'The Lambda function name is already in use. Nothing was created; inspect the matching function before continuing.'
}

if ($apis.Count -gt 0) {
  if (
    -not $script:state.ApiCreated -or
    $script:state.ApiId -notin $apis
  ) {
    throw 'The API name is already in use. Nothing was created; inspect the matching API before continuing.'
  }
}

if (
  $logGroups -contains $lambdaLogGroup -and
  -not $script:state.LambdaLogGroupCreated
) {
  throw "Log group $lambdaLogGroup already exists. Nothing was changed."
}

if ($roles.Count -gt 0 -and $functions.Count -gt 0 -and $apis.Count -gt 0) {
  Write-Output 'Resuming the recorded ChillSwitch deployment.'
}

if (-not $tableExists) {
  Invoke-Aws @(
    'dynamodb', 'create-table',
    '--table-name', $tableName,
    '--attribute-definitions',
    'AttributeName=placeId,AttributeType=S',
    'AttributeName=reportKey,AttributeType=S',
    '--key-schema',
    'AttributeName=placeId,KeyType=HASH',
    'AttributeName=reportKey,KeyType=RANGE',
    '--billing-mode', 'PAY_PER_REQUEST',
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | Out-Null

  $script:state.TableCreated = $true
  Save-State

  Invoke-Aws @(
    'dynamodb', 'wait', 'table-exists',
    '--table-name', $tableName,
    '--profile', $profile,
    '--region', $region
  ) | Out-Null

  Invoke-Aws @(
    'dynamodb', 'update-time-to-live',
    '--table-name', $tableName,
    '--time-to-live-specification', 'Enabled=true,AttributeName=expiresAt',
    '--profile', $profile,
    '--region', $region
  ) | Out-Null
}

$trustPolicy = @{
  Version = '2012-10-17'
  Statement = @(
    @{
      Effect = 'Allow'
      Principal = @{ Service = 'lambda.amazonaws.com' }
      Action = 'sts:AssumeRole'
    }
  )
}

$policyArn = "arn:aws:dynamodb:${region}:$($identity.Account):table/$tableName"
$logsArn = "arn:aws:logs:${region}:$($identity.Account):log-group:${lambdaLogGroup}:*"
$runtimePolicy = @{
  Version = '2012-10-17'
  Statement = @(
    @{
      Effect = 'Allow'
      Action = @('dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query')
      Resource = $policyArn
    },
    @{
      Effect = 'Allow'
      Action = @('logs:CreateLogStream', 'logs:PutLogEvents')
      Resource = $logsArn
    }
  )
}

$null = New-Item -Path $buildPath -ItemType Directory -Force
$trustPolicyFile = Write-CliJson 'trust-policy.json' $trustPolicy
$runtimePolicyFile = Write-CliJson 'runtime-policy.json' $runtimePolicy

if (-not $script:state.RoleCreated) {
  Invoke-Aws @(
    'iam', 'create-role',
    '--role-name', $roleName,
    '--assume-role-policy-document', $trustPolicyFile,
    '--description', 'Least-privilege execution role for ChillSwitch check-in reports.',
    '--profile', $profile,
    '--output', 'json'
  ) | Out-Null
  $script:state.RoleCreated = $true
  Save-State
}

Invoke-Aws @(
  'iam', 'put-role-policy',
  '--role-name', $roleName,
  '--policy-name', $policyName,
  '--policy-document', $runtimePolicyFile,
  '--profile', $profile
) | Out-Null

if (-not $script:state.RolePolicyCreated) {
  $script:state.RolePolicyCreated = $true
  Save-State
}

if (-not $script:state.LambdaLogGroupCreated) {
  Invoke-Aws @(
    'logs', 'create-log-group',
    '--log-group-name', $lambdaLogGroup,
    '--profile', $profile,
    '--region', $region
  ) | Out-Null
  $script:state.LambdaLogGroupCreated = $true
  Save-State
}

Invoke-Aws @(
  'logs', 'put-retention-policy',
  '--log-group-name', $lambdaLogGroup,
  '--retention-in-days', '7',
  '--profile', $profile,
  '--region', $region
) | Out-Null

if (Test-Path $buildPath) {
  Remove-Item -Path $buildPath -Recurse -Force
}
New-Item -Path $buildPath -ItemType Directory | Out-Null
$lambdaHandlerPath = Join-Path $buildPath 'backend'
New-Item -Path $lambdaHandlerPath -ItemType Directory | Out-Null
Copy-Item -Path (Join-Path $PSScriptRoot 'handler.mjs') -Destination $lambdaHandlerPath
Copy-Item -Path (Join-Path $PSScriptRoot 'weather.mjs') -Destination $lambdaHandlerPath
Copy-Item -Path (Join-Path $PSScriptRoot 'package.json') -Destination $buildPath
Copy-Item -Path (Join-Path $PSScriptRoot 'package-lock.json') -Destination $buildPath

$sharedFiles = @(
  'src\config\weights.js',
  'src\config\simulation.js',
  'src\config\weather.js',
  'src\data\destinations.js',
  'src\data\hourlyCrowdProfiles.js',
  'src\engine\crowd.js',
  'src\engine\recommendations.js',
  'src\engine\suitability.js',
  'src\engine\weather.js',
  'src\utils\destinationMetrics.js'
)

foreach ($relativePath in $sharedFiles) {
  $sourcePath = Join-Path $projectRoot $relativePath
  $destinationPath = Join-Path $buildPath $relativePath
  $destinationDirectory = Split-Path -Parent $destinationPath
  New-Item -Path $destinationDirectory -ItemType Directory -Force | Out-Null
  Copy-Item -Path $sourcePath -Destination $destinationPath
}

Push-Location $buildPath
try {
  npm ci --omit=dev
  if ($LASTEXITCODE -ne 0) {
    throw 'Could not install the Lambda production dependencies.'
  }
} finally {
  Pop-Location
}

Compress-Archive -Path (Join-Path $buildPath '*') -DestinationPath $zipPath -Force

$role = Invoke-Aws @(
  'iam', 'get-role',
  '--role-name', $roleName,
  '--profile', $profile,
  '--query', 'Role.Arn',
  '--output', 'text'
)

Start-Sleep -Seconds 10

$lambdaConfiguration = @{
  Variables = @{
    CHECKINS_TABLE = $tableName
  }
}
$lambdaConfigurationFile = Write-CliJson 'lambda-environment.json' $lambdaConfiguration

$lambdaTimeout = 5
if ($IncludeWeatherPipeline -or $script:state.WeatherScheduleCreated) {
  $lambdaTimeout = 15
}

if (-not $script:state.LambdaCreated) {
  Invoke-Aws @(
    'lambda', 'create-function',
    '--function-name', $functionName,
    '--runtime', 'nodejs22.x',
    '--handler', 'backend/handler.handler',
    '--role', $role,
    '--timeout', "$lambdaTimeout",
    '--memory-size', '128',
    '--architectures', 'arm64',
    '--environment', $lambdaConfigurationFile,
    '--zip-file', "fileb://$zipPath",
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | Out-Null
  $script:state.LambdaCreated = $true
  Save-State

  Invoke-Aws @(
    'lambda', 'wait', 'function-active-v2',
    '--function-name', $functionName,
    '--profile', $profile,
    '--region', $region
  ) | Out-Null
} else {
  Invoke-Aws @(
    'lambda', 'update-function-code',
    '--function-name', $functionName,
    '--zip-file', "fileb://$zipPath",
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | Out-Null

  Invoke-Aws @(
    'lambda', 'wait', 'function-updated',
    '--function-name', $functionName,
    '--profile', $profile,
    '--region', $region
  ) | Out-Null
}

Invoke-Aws @(
  'lambda', 'update-function-configuration',
  '--function-name', $functionName,
  '--handler', 'backend/handler.handler',
  '--timeout', "$lambdaTimeout",
  '--environment', $lambdaConfigurationFile,
  '--profile', $profile,
  '--region', $region,
  '--output', 'json'
) | Out-Null

Invoke-Aws @(
  'lambda', 'wait', 'function-updated',
  '--function-name', $functionName,
  '--profile', $profile,
  '--region', $region
) | Out-Null

$lambdaArn = Invoke-Aws @(
  'lambda', 'get-function',
  '--function-name', $functionName,
  '--profile', $profile,
  '--region', $region,
  '--query', 'Configuration.FunctionArn',
  '--output', 'text'
)

$corsConfiguration = @{
  AllowOrigins = @('http://localhost:5173', 'http://127.0.0.1:5173')
  AllowMethods = @('GET', 'POST')
  AllowHeaders = @('content-type')
  AllowCredentials = $false
  MaxAge = 300
}
$corsConfigurationFile = Write-CliJson 'cors-configuration.json' $corsConfiguration

$api = $null
if (-not $script:state.ApiCreated) {
  $api = Invoke-Aws @(
    'apigatewayv2', 'create-api',
    '--name', $apiName,
    '--protocol-type', 'HTTP',
    '--cors-configuration', $corsConfigurationFile,
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | ConvertFrom-Json
  $script:state.ApiId = $api.ApiId
  $script:state.ApiCreated = $true
  Save-State
} else {
  $api = [pscustomobject]@{
    ApiId = $script:state.ApiId
  }
}

$integration = $null
if (-not $script:state.IntegrationCreated) {
  $integration = Invoke-Aws @(
    'apigatewayv2', 'create-integration',
    '--api-id', $api.ApiId,
    '--integration-type', 'AWS_PROXY',
    '--integration-uri', $lambdaArn,
    '--payload-format-version', '2.0',
    '--timeout-in-millis', '5000',
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | ConvertFrom-Json
  $script:state.IntegrationId = $integration.IntegrationId
  $script:state.IntegrationCreated = $true
  Save-State
} else {
  $integration = [pscustomobject]@{
    IntegrationId = $script:state.IntegrationId
  }
}

$routes = Invoke-Aws @(
  'apigatewayv2', 'get-routes',
  '--api-id', $api.ApiId,
  '--profile', $profile,
  '--region', $region,
  '--output', 'json'
) | ConvertFrom-Json

foreach ($method in @('GET', 'POST')) {
  $routeProperty = if ($method -eq 'GET') { 'GetRouteCreated' } else { 'PostRouteCreated' }
  $routeKey = "$method /checkins"
  $existingRoute = @($routes.Items | Where-Object { $_.RouteKey -eq $routeKey })

  if ($existingRoute.Count -gt 0) {
    if ($existingRoute[0].Target -ne "integrations/$($integration.IntegrationId)") {
      throw "Route $routeKey is attached to an unexpected integration."
    }

    $script:state[$routeProperty] = $true
    Save-State
    continue
  }

  Invoke-Aws @(
    'apigatewayv2', 'create-route',
    '--api-id', $api.ApiId,
    '--route-key', $routeKey,
    '--target', "integrations/$($integration.IntegrationId)",
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | Out-Null
  $script:state[$routeProperty] = $true
  Save-State
}

$additionalRoutes = @(
  @{
    RouteKey = 'GET /recommend'
    StateProperty = 'RecommendRouteCreated'
  },
  @{
    RouteKey = 'GET /state'
    StateProperty = 'StateRouteCreated'
  },
  @{
    RouteKey = 'POST /simulation'
    StateProperty = 'SimulationRouteCreated'
  }
)

foreach ($route in $additionalRoutes) {
  $existingRoute = @(
    $routes.Items | Where-Object { $_.RouteKey -eq $route.RouteKey }
  )

  if ($existingRoute.Count -gt 0) {
    if ($existingRoute[0].Target -ne "integrations/$($integration.IntegrationId)") {
      throw "Route $($route.RouteKey) is attached to an unexpected integration."
    }

    $script:state[$route.StateProperty] = $true
    Save-State
    continue
  }

  Invoke-Aws @(
    'apigatewayv2', 'create-route',
    '--api-id', $api.ApiId,
    '--route-key', $route.RouteKey,
    '--target', "integrations/$($integration.IntegrationId)",
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | Out-Null
  $script:state[$route.StateProperty] = $true
  Save-State
}

$stages = Invoke-Aws @(
  'apigatewayv2', 'get-stages',
  '--api-id', $api.ApiId,
  '--profile', $profile,
  '--region', $region,
  '--output', 'json'
) | ConvertFrom-Json

if (-not $script:state.StageCreated) {
  if (@($stages.Items | Where-Object { $_.StageName -eq '$default' }).Count -eq 0) {
    Invoke-Aws @(
      'apigatewayv2', 'create-stage',
      '--api-id', $api.ApiId,
      '--stage-name', '$default',
      '--auto-deploy',
      '--profile', $profile,
      '--region', $region,
      '--output', 'json'
    ) | Out-Null
  }
  $script:state.StageCreated = $true
  Save-State
}

$routeSettings = @{
  'GET /checkins' = @{
    ThrottlingBurstLimit = 2
    ThrottlingRateLimit = 1
  }
  'POST /checkins' = @{
    ThrottlingBurstLimit = 2
    ThrottlingRateLimit = 1
  }
  'GET /recommend' = @{
    ThrottlingBurstLimit = 2
    ThrottlingRateLimit = 1
  }
  'GET /state' = @{
    ThrottlingBurstLimit = 2
    ThrottlingRateLimit = 1
  }
  'POST /simulation' = @{
    ThrottlingBurstLimit = 2
    ThrottlingRateLimit = 1
  }
}
$routeSettingsFile = Write-CliJson 'route-settings.json' $routeSettings

Invoke-Aws @(
  'apigatewayv2', 'update-stage',
  '--api-id', $api.ApiId,
  '--stage-name', '$default',
  '--route-settings', $routeSettingsFile,
  '--profile', $profile,
  '--region', $region,
  '--output', 'json'
) | Out-Null

$accountId = $identity.Account
foreach ($method in @('GET', 'POST')) {
  $permissionProperty = if ($method -eq 'GET') { 'GetPermissionCreated' } else { 'PostPermissionCreated' }
  if ($script:state[$permissionProperty]) {
    continue
  }

  $sourceArn = "arn:aws:execute-api:${region}:${accountId}:$($api.ApiId)/*/$method/checkins"
  Invoke-Aws @(
    'lambda', 'add-permission',
    '--function-name', $functionName,
    '--statement-id', "AllowChillSwitchApiGateway$method",
    '--action', 'lambda:InvokeFunction',
    '--principal', 'apigateway.amazonaws.com',
    '--source-arn', $sourceArn,
    '--profile', $profile,
    '--region', $region
  ) | Out-Null
  $script:state[$permissionProperty] = $true
  Save-State
}

$additionalPermissions = @(
  @{
    Method = 'GET'
    Path = 'recommend'
    StatementId = 'AllowChillSwitchApiGatewayGetRecommend'
    StateProperty = 'RecommendPermissionCreated'
  },
  @{
    Method = 'GET'
    Path = 'state'
    StatementId = 'AllowChillSwitchApiGatewayGetState'
    StateProperty = 'StatePermissionCreated'
  },
  @{
    Method = 'POST'
    Path = 'simulation'
    StatementId = 'AllowChillSwitchApiGatewayPostSimulation'
    StateProperty = 'SimulationPermissionCreated'
  }
)

foreach ($permission in $additionalPermissions) {
  if ($script:state[$permission.StateProperty]) {
    continue
  }

  $sourceArn = "arn:aws:execute-api:${region}:${accountId}:$($api.ApiId)/*/$($permission.Method)/$($permission.Path)"
  Invoke-Aws @(
    'lambda', 'add-permission',
    '--function-name', $functionName,
    '--statement-id', $permission.StatementId,
    '--action', 'lambda:InvokeFunction',
    '--principal', 'apigateway.amazonaws.com',
    '--source-arn', $sourceArn,
    '--profile', $profile,
    '--region', $region
  ) | Out-Null
  $script:state[$permission.StateProperty] = $true
  Save-State
}

$weatherScheduleDeployed = $false
if ($IncludeWeatherPipeline) {
  $weatherSchedulerTrustPolicy = @{
    Version = '2012-10-17'
    Statement = @(
      @{
        Effect = 'Allow'
        Principal = @{ Service = 'scheduler.amazonaws.com' }
        Action = 'sts:AssumeRole'
        Condition = @{
          StringEquals = @{ 'aws:SourceAccount' = $identity.Account }
          ArnEquals = @{
            'aws:SourceArn' = "arn:aws:scheduler:${region}:$($identity.Account):schedule-group/default"
          }
        }
      }
    )
  }
  $weatherSchedulerPolicy = @{
    Version = '2012-10-17'
    Statement = @(
      @{
        Effect = 'Allow'
        Action = 'lambda:InvokeFunction'
        Resource = $lambdaArn
      }
    )
  }
  $weatherSchedulerTrustFile = Write-CliJson 'weather-scheduler-trust.json' $weatherSchedulerTrustPolicy
  $weatherSchedulerPolicyFile = Write-CliJson 'weather-scheduler-policy.json' $weatherSchedulerPolicy

  if (-not $script:state.WeatherSchedulerRoleCreated) {
    Invoke-Aws @(
      'iam', 'create-role',
      '--role-name', $weatherSchedulerRoleName,
      '--assume-role-policy-document', $weatherSchedulerTrustFile,
      '--description', 'Allows the ChillSwitch hourly weather schedule to invoke its existing Lambda.',
      '--profile', $profile,
      '--output', 'json'
    ) | Out-Null
    $script:state.WeatherSchedulerRoleCreated = $true
    Save-State
  } else {
    Invoke-Aws @(
      'iam', 'update-assume-role-policy',
      '--role-name', $weatherSchedulerRoleName,
      '--policy-document', $weatherSchedulerTrustFile,
      '--profile', $profile
    ) | Out-Null
  }

  Invoke-Aws @(
    'iam', 'put-role-policy',
    '--role-name', $weatherSchedulerRoleName,
    '--policy-name', 'ChillSwitchWeatherSchedulerInvokePolicy',
    '--policy-document', $weatherSchedulerPolicyFile,
    '--profile', $profile
  ) | Out-Null

  Start-Sleep -Seconds 10

  $weatherSchedulerRoleArn = Invoke-Aws @(
    'iam', 'get-role',
    '--role-name', $weatherSchedulerRoleName,
    '--profile', $profile,
    '--query', 'Role.Arn',
    '--output', 'text'
  )
  $script:state.WeatherSchedulerRoleArn = $weatherSchedulerRoleArn
  Save-State

  $weatherTarget = @{
    Arn = $lambdaArn
    RoleArn = $weatherSchedulerRoleArn
    Input = '{"source":"chillswitch.weather.hourly"}'
    RetryPolicy = @{
      MaximumEventAgeInSeconds = 3600
      MaximumRetryAttempts = 2
    }
  }
  $weatherTargetFile = Write-CliJson 'weather-schedule-target.json' $weatherTarget
  $weatherScheduleAction = if ($script:state.WeatherScheduleCreated) {
    'update-schedule'
  } else {
    'create-schedule'
  }

  Invoke-Aws @(
    'scheduler', $weatherScheduleAction,
    '--name', $weatherScheduleName,
    '--schedule-expression', 'rate(1 hour)',
    '--schedule-expression-timezone', 'UTC',
    '--flexible-time-window', 'Mode=OFF',
    '--target', $weatherTargetFile,
    '--state', 'ENABLED',
    '--profile', $profile,
    '--region', $region,
    '--output', 'json'
  ) | Out-Null
  $script:state.WeatherScheduleCreated = $true
  Save-State
  $weatherScheduleDeployed = $true
}

$script:state | ConvertTo-Json -Depth 8 |
  Set-Content -Path $statePath -Encoding utf8

if (Test-Path $buildPath) {
  Remove-Item -Path $buildPath -Recurse -Force
}

Write-Output "Deployment complete in $region."
Write-Output "Check-ins API: https://$($api.ApiId).execute-api.$region.amazonaws.com/checkins"
Write-Output "Recommendations API: https://$($api.ApiId).execute-api.$region.amazonaws.com/recommend"
Write-Output "Simulation state API: https://$($api.ApiId).execute-api.$region.amazonaws.com/state"
Write-Output "Simulation controls API: https://$($api.ApiId).execute-api.$region.amazonaws.com/simulation"
if ($weatherScheduleDeployed -or $script:state.WeatherScheduleCreated) {
  Write-Output "Hourly weather sync: EventBridge Scheduler $weatherScheduleName"
}
Write-Output 'Allowed CORS origins: http://localhost:5173, http://127.0.0.1:5173'
Write-Output "Deployment resource state: $statePath"
