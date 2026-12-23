# Vyper / Ethereum 订单托管 Demo

[delivery_escrow.vy](contracts/delivery_escrow.vy) 与 Solidity 示例共享 fund、deliver、confirm、cancel、dispute、resolve、withdraw 接口。使用 Vyper 0.4.3 的 @deploy、@nonreentrant、事件与 HashMap，练习可读合约、角色隔离及主动提现。

在仓库根目录使用 Python 3.12 与 Node.js 24：

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r demos/vyper/requirements-lock.txt
npm ci --ignore-scripts
VYPER_BIN="$PWD/.venv/bin/vyper" npm run test:vyper
```

测试编译为 Shanghai EVM 字节码，并运行与 Solidity 相同的完整业务断言。VYPER_BIN 只用于指定编译器路径，默认查找 PATH 中的 vyper。

业务流程：买方精确付款 → 卖方交付 → 买方确认 → 卖方提现；未按期交付走取消退款；交付后争议冻结资金，由仲裁者判定放款/退款。非法角色、金额、状态及重复结算会被拒绝。

与 Solidity 对照阅读时，关注 Vyper 的装饰器、显式 self 状态、内部 transition 函数和非重入锁。完整权限表与当前限制见 [业务状态机](../../docs/business-flow.md)。

## 订单条款与 Gas

买方、卖方、仲裁者、价格和截止时间在部署时写入 `public(immutable(...))`。原有公开读取函数仍可调用，状态与待提现额度继续使用存储。共享 EVM 测试会校验这五个值，以及截止时间和部署区块时间的关系。

下表基于 Vyper 0.4.3、Hardhat 3.25.0 的 Shanghai 本地网络。以提交 `6cdf7c8` 为基线，固定同一组账户、价格 1 ETH、期限 3600 秒，从每笔成功交易的回执读取 `gasUsed` 并求和。退款路径在截止时刻取消。各路径均包含部署与最终提现。

| 路径 | 基线 Gas | 优化后 Gas | 节省 |
|---|---:|---:|---:|
| 付款、交付、确认、提现 | 896,548 | 828,429 | 7.60% |
| 付款、到期取消、提现 | 865,100 | 801,065 | 7.40% |
| 付款、交付、争议、仲裁放款、提现 | 926,442 | 856,239 | 7.58% |

单笔部署从 705,708 降至 654,261 Gas，提现仍为 51,949 Gas。固定值改为由部署后的代码提供，编译后的字节码体积随之增加。
