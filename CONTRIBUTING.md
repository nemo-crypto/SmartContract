# 贡献指南

扩展 Solidity 实验室前阅读 [开发实战](docs/lab-development.md)。新增场景时同步更新菜单、测试与预期输出。

## 开发流程

1. 在仓库根目录使用 Node.js 24，执行 `npm ci --ignore-scripts`。先用 `npm test` 跑 Solidity，其他工具见[四语言示例](demos/README.md)。
2. 修改业务规则时先对照[权限表](docs/business-flow.md)。明确允许操作的角色、前置状态、截止时刻和最终收款人。若四种实现有差异，在对应 README 说明原因。
3. Solidity 和 Vyper 共用测试，用相同场景检查两份 ABI。已广播的交易须等待收据，拒绝路径要区分合约回滚与工具错误。Rust 对失败操作比较修改前后的账本，Move 负向用例指定 abort_code。
4. 新增依赖时提交对应锁文件，注明用途，保持业务测试离线。不要提交本地账户、构建目录和真实资金配置。

## 提交前检查

激活安装了 Vyper 的虚拟环境，确保 Cargo 和 Aptos CLI 在 PATH 中，再执行以下命令。

```sh
npm run format:check
npm audit --audit-level=high
cargo fmt --manifest-path demos/rust/Cargo.toml -- --check
cargo clippy --locked --manifest-path demos/rust/Cargo.toml --all-targets -- -D warnings
npm run test:all
git diff --check
```

用 `npm run test:evm` 可单独运行两个 EVM 示例。格式修正使用 `npx --no-install prettier --write "demos/evm-tests/*.mjs" "demos/labs/*.mjs" hardhat.config.js package.json` 和 `cargo fmt --manifest-path demos/rust/Cargo.toml`。

提交说明请列出行为变化、测试命令及未验证项。变更接口、状态编号、金额精度或信任假设时，请说明对已有示例的影响。
