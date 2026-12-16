# LeanProof

## 直接安装 Web 插件 · v0.5.0

[下载 dsh-leanproof-0.5.0.tgz](https://github.com/fdhdd/LeanProof/raw/main/downloads/dsh-leanproof-0.5.0.tgz) · [SHA-256 校验值](downloads/dsh-leanproof-0.5.0.tgz.sha256)

安装包内含六个工具、定理索引和练习项目。无需克隆仓库或编译 TypeScript。已在 Windows、Node 24.19.0、DSH 0.2.2-rc.5、pnpm 12.29.0、Lean 4.35.0 验证。包声明的 DSH 版本精确限定到该版本。确保 pnpm、elan 和 lake 在 PATH 中可用。

已有匹配的 DSH Web 时，先关闭运行中的服务。在安装包所在目录打开 PowerShell，保留原始 tgz 文件，无需解压。

```powershell
dsh --version
elan toolchain install leanprover/lean4:v4.35.0
dsh plugin --profile web add ./dsh-leanproof-0.5.0.tgz
dsh web
```

没有全局 dsh 命令时可用 npm 安装固定版本，或使用下方源码路线。首次使用 Web 时可先运行一次 dsh web 初始化 Web 配置，再按 Ctrl+C 退出后安装。

```powershell
npm.cmd install -g @deepseek-ai/dsh@0.2.2-rc.5
```

配置模型后新建会话，选择 **LeanProof**（dsh-leanproof）。建议发送以下请求。

> 请分别用 lean_check 和 lean_verify 检查 Placeholder.lean，展示警告和严格验证结果。

预期普通检查返回 success 并显示 sorry 警告，严格验证返回 rejected。然后尝试下方 Showcase.lean 修正示例。该预设默认使用 DSH_HOME 下的 leanproof/demo-v1，未设置时通常在用户目录的 .dsh 下。启动时只补充缺失文件。重新演示可先备份并移走 Showcase.lean，再重启 Web。卸载会保留练习文件。

```powershell
dsh plugin --profile web remove dsh-leanproof
```

开发者可在根目录执行 npm.cmd ci 和 npm.cmd run bundle 重新生成安装包及校验文件。bundle/ 下包含组合包声明、Web 预设及入口。根目录是开发工程，直接安装请使用上面的 tgz。

## 源码与两场汇报


在 DSH 中检查 Lean 4 证明，并用真实编译结果验证修改。仓库保留两个可独立演示的版本，共用根目录安装的依赖。

| 版本 | 位置 | 内容 |
| --- | --- | --- |
| 汇报一 · v0.3.0 | [src](src/plugin.ts) | 从最小插件到 lean_check，含五阶段教学快照 |
| 汇报二 · v0.4.0 | [汇报二](汇报二/src/extras.ts) | 六个工具协作，演示查询、修正、严格验证和 Lake 构建 |

## 本地运行

已在 Windows、Node.js 24.19.0、DSH 0.2.2-rc.5 和 Lean 4.35.0 环境开发。准备 Node.js 24.9 以上的兼容版本及 elan，确保 lake 命令可用。首次使用可能需要下载项目指定的 Lean 工具链。

在仓库根目录使用 PowerShell 安装和构建。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd --prefix 汇报二 run build
```

汇报一的基础验证和 Web 入口如下。

```powershell
npm.cmd test
npm.cmd run stages:verify
npm.cmd run tool:check -- --file Success.lean --timeout 30000
node 客户端接入/start-web.mjs
```

新建会话选择「LeanProof 演示」。用 Ctrl+C 关闭服务后，再启动汇报二。两套 Web 启动器共用本地 .dsh-web-leanproof 目录，首次使用需要在模型设置中配置凭据。

```powershell
Set-Location 汇报二
npm.cmd test
node reset.mjs
node web.mjs
```

在浏览器新建会话，选择「汇报二 · LeanProof」。示例请求如下。

> 先用 lean_check 检查 Showcase.lean，用 lean_goal 查看第 2 行目标，再用 lean_search 找合适的定理。保持原命题，调用 lean_repair 提交单行证明，最后分别调用 lean_check、lean_verify 和 lean_build，报告真实结果。

## 如何读结果

| 工具 | 能力与边界 |
| --- | --- |
| lean_check | 单文件检查，区分编译失败、运行错误、超时和取消。用 result.value.status 判断结果 |
| lean_goal | 在内存副本插入 trace_state，查看独立缩进策略行执行前的目标。行号从 1 开始 |
| lean_search | 搜索七个命名空间的定理名称，返回类型和最多 8 个候选。使用 Lean 4.35.0 生成的 [索引](汇报二/Index.lean) |
| lean_repair | 只改 Showcase.lean 的一行证明。验证候选后保存并重检 |
| lean_verify | 对 demo_add 固定题目比较首行并审计公理依赖。接受 propext、Classical.choice、Quot.sound，拒绝 sorryAx 和超出允许范围的公理 |
| lean_build | 构建 Lake 默认目标 Showcase 及其依赖。未被导入的反例文件不会参与构建 |

只在可信本地项目中运行。测试 Placeholder.lean 可以看到普通检查成功而严格验证拒绝。严格验证使用固定题目规则，等价改写首行也可能被拒绝。

## 开发过程与复现

本仓库从已有本地工程整理。历史按实际保存的快照和功能模块分批导入，提交时间记录整理过程。教学阶段是源码快照，原始工程未保留逐次 Git 历史。

1. 搭建最小入口、CLI 和 Lean 子进程检查。
2. 接入 DSH 工具系统，分离诊断解析、规范输出和可读反馈。
3. 添加超时、取消、卸载和恢复测试。[五阶段教程](stages/tutorial/README.md) 可逐步阅读。
4. 接入 Web 预设，形成汇报一。
5. 增加真实 Lake 目标、定理索引与五个扩展工具，形成汇报二。
6. 用隔离项目测试错误证明、修改前后差异、占位符与构建。汇报二目录下运行 node web.mjs --live-test 可通过 Web 后端发起真实模型测试，使用已配置的模型并可能产生费用。运行结束后检查 reports/live-*/evidence.json 的 pass 和实际调用顺序。普通 npm test 不调用联网模型。

使用 git log --reverse --oneline 查看提交过程。仓库不包含本机凭据、会话、个人录屏、依赖和生成的测试报告。
