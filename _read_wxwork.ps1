# 企业微信消息读取（UI Automation，非 OCR）
# 用法：先登录企业微信并打开目标群窗口，然后运行本脚本
# 输出：_wxwork_msgs.txt（每次覆盖，追加历史到 _wxwork_history.txt）

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$ErrorActionPreference = "Stop"
$outFile = Join-Path $PSScriptRoot "_wxwork_msgs.txt"
$histFile = Join-Path $PSScriptRoot "_wxwork_history.txt"

function Get-WxWorkWindow {
    $root = [System.Windows.Automation.AutomationElement]::RootElement
    $cond = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::ClassNameProperty, "WXWork")
    $w = $root.FindFirst([System.Windows.Automation.TreeScope]::Children, $cond)
    if ($w) { return $w }

    # 类名不一定叫 WXWork，退回按进程名找
    $procs = Get-Process -Name "WXWork" -ErrorAction SilentlyContinue
    if (-not $procs) { return $null }
    foreach ($p in $procs) {
        $c = New-Object System.Windows.Automation.PropertyCondition(
            [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $p.Id)
        $w = $root.FindFirst([System.Windows.Automation.TreeScope]::Children, $c)
        if ($w) { return $w }
    }
    return $null
}

function Walk($el, $depth, $acc) {
    if ($depth -gt 25) { return }
    try {
        $name = $el.Current.Name
        $type = $el.Current.ControlType.ProgrammaticName
        if ($name -and $name.Trim().Length -gt 0) {
            $acc.Add([pscustomobject]@{ Type = $type; Name = $name.Trim() })
        }
        $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
        $child = $walker.GetFirstChild($el)
        while ($child) {
            Walk $child ($depth + 1) $acc
            $child = $walker.GetNextSibling($child)
        }
    } catch { }
}

$win = Get-WxWorkWindow
if (-not $win) {
    "找不到企业微信窗口。请先打开并登录企业微信，进到那个群。" | Tee-Object -FilePath $outFile
    exit 1
}

"窗口: " + $win.Current.Name
$acc = New-Object System.Collections.ArrayList
Walk $win 0 $acc

$lines = $acc | Where-Object { $_.Name.Length -gt 1 } | ForEach-Object { $_.Name }
$text = ($lines -join "`n")

[System.IO.File]::WriteAllText($outFile, $text, [System.Text.UTF8Encoding]::new($false))
Add-Content -Path $histFile -Value ("`n===== " + (Get-Date -Format "yyyy-MM-dd HH:mm:ss") + " =====") -Encoding UTF8
Add-Content -Path $histFile -Value $text -Encoding UTF8

"共读出 " + $lines.Count + " 段文本，已写入 $outFile"
"`n=== 含 v18 / 带body 的行 ==="
$lines | Where-Object { $_ -match 'v18|带body|移动签到|ydsign' } | Select-Object -First 30
