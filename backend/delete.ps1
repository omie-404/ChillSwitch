$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$profile = 'chillswitch'
$statePath = Join-Path $PSScriptRoot 'deployment-info.json'
$awsPath = Join-Path $env:LOCALAPPDATA 'Programs\Amazon\AWSCLIV2\aws.exe'

if (-not (Test-Path $statePath)) {
  throw 'Deployment state was not found. No AWS resources were deleted.'
}

if (-not (Test-Path $awsPath)) {
  throw 'AWS CLI v2 was not found. No AWS resources were deleted.'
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
  throw 'The active AWS account or saved region does not match this deployment. No resources were deleted.'
}

$confirmation = Read-Host "Type DELETE CHILLSWITCH RESOURCES to remove this deployment in $($state.Region)"
if ($confirmation -cne 'DELETE CHILLSWITCH RESOURCES') {
  Write-Output 'No resources were deleted.'
  exit 0
}

if ($state.ApiCreated -and $state.ApiId) {
  Invoke-Aws @(
    'apigatewayv2', 'delete-api',
    '--api-id', $state.ApiId,
    '--profile', $profile,
    '--region', $state.Region
  ) | Out-Null
  Write-Output "Deleted API Gateway API $($state.ApiId), including its routes, integration, and default stage."
}

if ($state.LambdaCreated) {
  Invoke-Aws @(
    'lambda', 'delete-function',
    '--function-name', 'chillswitch-checkins',
    '--profile', $profile,
    '--region', $state.Region
  ) | Out-Null
  Write-Output 'Deleted Lambda function and its API invocation permissions.'
}

if ($state.LambdaLogGroupCreated) {
  Invoke-Aws @(
    'logs', 'delete-log-group',
    '--log-group-name', '/aws/lambda/chillswitch-checkins',
    '--profile', $profile,
    '--region', $state.Region
  ) | Out-Null
  Write-Output 'Deleted the Lambda CloudWatch log group.'
}

if ($state.RolePolicyCreated) {
  Invoke-Aws @(
    'iam', 'delete-role-policy',
    '--role-name', 'ChillSwitchCheckInsExecutionRole',
    '--policy-name', 'ChillSwitchCheckInsRuntimePolicy',
    '--profile', $profile
  ) | Out-Null
  Write-Output 'Deleted the Lambda role inline policy.'
}

if ($state.RoleCreated) {
  Invoke-Aws @(
    'iam', 'delete-role',
    '--role-name', 'ChillSwitchCheckInsExecutionRole',
    '--profile', $profile
  ) | Out-Null
  Write-Output 'Deleted the Lambda execution role.'
}

if ($state.TableCreated) {
  Invoke-Aws @(
    'dynamodb', 'delete-table',
    '--table-name', $state.TableName,
    '--profile', $profile,
    '--region', $state.Region
  ) | Out-Null
  Write-Output "Deleted DynamoDB table $($state.TableName), which this deployment created."
} else {
  Write-Output "Kept DynamoDB table $($state.TableName) because this deployment did not create it."
}

Remove-Item -Path $statePath -Force
$buildPath = Join-Path $PSScriptRoot '.build'
if (Test-Path $buildPath) {
  Remove-Item -Path $buildPath -Recurse -Force
}

Write-Output 'ChillSwitch AWS backend resources have been removed.'
