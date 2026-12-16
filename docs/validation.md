# 本地验证记录

## 2026-12-16 · Solidity 场景实验室

Node.js 24.14.1，solc 0.8.39，Vyper 0.4.3。以下数字有包含关系，不能直接相加。

| 命令 | 本次结果 | 范围 |
|---|---|---|
| `npm run demo -- all` | 11 条通过 | 9 类新业务的 CLI 与事件输出 |
| `npm run test:labs` | 22 / 22 | 上述 11 条流程和另 11 项初始化、边界、分账、回滚检查 |
| `npm run test:evm` | 44 / 44 | 22 项实验室、11 项 Solidity 托管、11 项 Vyper 托管 |

自定义报价 10000、20000、1000、30 返回 1813。未知场景、缺少参数、零储备和输出取整为零均以非零状态退出。[开发实战](lab-development.md) 的会员读写脚本和多付拒绝示例单独验证通过。格式检查通过，npm audit 本次未报告已知依赖漏洞。此处未复跑 Rust 与 Move，以下保留早期记录。

## 2026-12-15 · 原交付托管基线

2026-12-15，macOS arm64，Node.js 24.14.1。共 42 项测试通过。测试使用临时本地账户或模拟额度，未使用真实钱包和公网 RPC。

| 示例 | 工具 | 结果 | 关键断言 |
|---|---|---|---|
| Solidity | solc 0.8.39、Hardhat 3.25.0、ethers 6.17.0 | 11 / 11 | Shanghai 内存网络，状态与提现事件、争议及截止时刻 |
| Vyper | Vyper 0.4.3、Python 3.12.16 | 11 / 11 | 编译为 Shanghai 字节码，运行同一套共享断言 |
| Rust | Rust 1.100.1、Cargo、Clippy | 7 / 7 | 多订单守恒、拒绝操作原子性、整数上界、期限边界 |
| Move | Aptos CLI 9.6.0、同版本标签的标准库 | 13 / 13 | 权限、时钟、托管与余额合计上界、截止时间溢出 |

EVM 测试分别指定到期前一秒及到期当秒的区块时间。负向断言只接受 ethers 的 CALL_EXCEPTION，交易已广播时等待回执。Rust CLI 示例最终输出 `buyer=900 seller=100 total=1000`。

## 复现

从根目录执行。先安装 Node.js 24、Python 3.12、Rust（含 rustfmt、Clippy）与 Aptos CLI 9.6.0。

```sh
npm ci --ignore-scripts
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r demos/vyper/requirements-lock.txt
npm run format:check
npm audit --audit-level=high
cargo fmt --manifest-path demos/rust/Cargo.toml -- --check
cargo clippy --locked --offline --manifest-path demos/rust/Cargo.toml --all-targets -- -D warnings
npm run test:all
npm run demo:rust
```

首次下载依赖需要网络。已缓存固定版本标准库时，可单独执行 `npm run test:move -- --skip-fetch-latest-git-deps`。本地 Move 验证使用该缓存，标准库提交为 `07490157d3250932a385010878a3c5ae7c1338bb`。

## 工具链检查

- 以提交 `addb16e` 为基线，npm 报告 40 项依赖告警。迁移到 Hardhat、更新编译器和 ethers 并固定间接依赖后，同日重新安装并执行 npm audit，报告 0 项。公告库会变动，复测以当前输出为准。
- `package.json` 的 overrides 固定 tmp、ws、zod。Hardhat 依赖的 zod 跨主版本覆盖，仅验证了本项目使用的内存网络与测试流程。上游兼容版本发布后应逐项复核并移除覆盖。
- Linux x64 glibc 的 npm 安装计划已用 dry-run 检查。[GitHub Actions](../.github/workflows/demos.yml) 分 EVM、Rust、Move 验证，实际状态以对应提交的运行记录为准。

业务假设、未覆盖风险及反馈方式见[安全说明](../SECURITY.md)。
