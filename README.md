# CCF 会议日历

非官方科研会议查询应用。提供 CCF 第七版 10 个领域 386 个国际学术会议（A 58、B 132、C 196）的事实目录，适用于选择投稿目标、检查截止时间和安排科研计划。

## 功能
按简称、全称、别名搜索，按学科领域、A/B/C 等级和年份筛选，收藏会议，查询会期、地点、投稿/摘要/通知等节点，显示原时区和北京时间。目录可离线浏览，日期依赖 CCF Deadlines 数据，覆盖不完整，必须以会议官方通知为准。

## macOS
macOS 13+、Xcode Command Line Tools、Python3。克隆仓库后：
\`\`\`bash
bash build.sh
open "build/CCF 会议日历.app"
\`\`\`
同时构建 Apple 芯片与 Intel 架构，本机签名，未公证。首次使用请点击「更新日期」联网获取当前数据。仓库不复制完整第三方 RSS 存档，默认附空日期快照，目录仍可离线搜索；日期抓取后本地存储。网页直接打开 web/index.html 可预览目录，但联网更新需桌面宿主。

## Windows
Windows 10/11 x64，Go 1.26、Microsoft Edge WebView2 Runtime。在 windows/app 运行：
\`\`\`powershell
go build -ldflags='-H=windowsgui' -o ../payload/CCFCalendar.exe .
\`\`\`
将仓库根目录的 web 文件夹复制到 windows/payload/web，运行 CCFCalendar.exe。该仓库不分发原始安装器、WebView2 DLL 或编译文件。Windows 源代码亦提供；实机请自行构建验证。

## 数据来源
- [CCF 推荐国际学术会议和期刊目录（第七版）](https://www.ccf.org.cn/Academic_Evaluation/By_category/2026-03-31/870181.shtml)：会议名称、等级、领域及链接等公开事实目录，原 PDF/HTML 不分发，也不声明 CCF 官方资料适用本项目许可证。
- [CCF Deadlines](https://github.com/ccfddl/ccf-deadlines)：日期上游，保留 CCFDDL-LICENSE.txt；应用联网从上游读取数据。原 RSS 快照未随源码分发。
- windows/OPEN-SOURCE-NOTICES.txt 保留原依赖许可说明。

收藏与缓存保存在用户本机。不是 CCF 官方软件，不能代替当届会议官网。自有代码未指定额外开源许可。
