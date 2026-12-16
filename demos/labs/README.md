# Solidity 场景实验室

从仓库根目录执行。需要 Node.js 24。安装依赖后，实验只使用本机 solc 和 Hardhat 内存链，不需要浏览器钱包、助记词或公网 RPC。每次实验重新部署，结束后丢弃链状态。

```sh
npm ci --ignore-scripts
npm run demo                 # 查看菜单
npm run demo -- split        # 第一个实验
npm run demo -- all          # 顺序运行全部 11 条流程
npm run test:labs            # 11 条流程 + 11 项额外检查
```

[开发实战](../../docs/lab-development.md) · [场景脚本](scenarios.mjs) · [测试](../evm-tests/labs.test.mjs) · [原有四语言交付托管](../README.md)

## 先看一次真实输出

```text
#2 Credited(Bob, 1)
#3 Withdrawn(Bob, 1)
按预期拒绝 · no credit
#4 Credited(Alice, 7) Credited(Bob, 2)
#5 Withdrawn(Alice, 7)
#6 Withdrawn(Bob, 2)
```

这是 split 的节选。井号后是本地块高。Owner 为部署者，Alice、Bob、Guest 为独立测试角色，金额是 wei。Credited 只登记待领款，Withdrawn 才实际付款。负向检查验证预期回滚原因。任意断言失败都会令进程以非零状态退出。

| 想学什么 | 场景名 | 观察结果 |
|---|---|---|
| 达标与超时退款 | goal / refund | 100 达标，99 分别退回 |
| 超价替换与结算 | auction | Alice 取回 10，卖家获得 15 |
| 按比例拆账 | split | 共 10 分成 7 和 3 |
| 按时间累积权益 | vesting | 先领 50，再领 51 |
| 会员有效期 | member | 续期保留剩余时间，过期重新起算 |
| 投票与平票 | vote / tie | 两票同意通过，一比一不通过 |
| 摘要存证 | cert | 未签发 → 有效 → 已撤销 |
| 库存和核销 | ticket | 退位后可补位，已使用不能核销两次 |
| 无状态定价 | quote | 对照两种费率，验证边界 |

## 01 · 众筹活动

运行 `npm run demo -- goal` 和 `npm run demo -- refund`。阅读 [Campaign.sol](contracts/Campaign.sol)。

- Owner 创建目标 100、期限 60 秒的活动。Alice 和 Bob 调用 pledge。截止前只收款，不允许提前提走。恰好到期时已经关闭出资。
- 成功路径中 40 + 60 刚好达标。Guest 也能调用 release，但只给创建者记账。Owner 再调用 withdraw。重复 release 被拒绝。
- 失败路径中 Alice 分两次付 25 和 15，Bob 付 59。到期后各自调用 refund 再 withdraw。Alice 退出后合约仍有 59，随后 Bob 领完。raised 是历史累计值，不能拿它显示可提余额。

**开发练习**　加一个只读的 refundable(account)，对未到期、已达标、已领过三种情况返回 0。保证它与 refund 的条件相同。该例没有提前取消、超募上限或里程碑放款。

## 02 · 英式竞拍

运行 `npm run demo -- auction`。阅读 [Auction.sol](contracts/Auction.sol)。

卖家发起，Alice 全额出价 10，Bob 同价会收到 low bid。Bob 改出 15 后，当前最高价为 15，合约余额为 25，其中 10 已经属于 Alice 的待领款。她可以在结束前取回。到期后任何人可触发 settle，只有卖家获得最高价。没有出价时也能结束，卖家待领款为 0。

**开发练习**　让 Alice 连续出价 10 和 12，核对她需要再支付完整的 12，同时可以领取上一笔 10。本例只处理价款，没有商品交付、NFT 转移或防延时竞价机制。

## 03 · 创作者分账

运行 `npm run demo -- split`。阅读 [Splitter.sol](contracts/Splitter.sol) 与 [Credits.sol](contracts/Credits.sol)。

Alice 的份额是 7000 bps，即 70%。每次计算累计应得额向下取整，再减去此前累计应得额。Bob 获得本次剩余部分。即使 Bob 中途提现，累计分成也不受影响。

| 入金 | 累计入金 | Alice 本次 | Bob 本次 |
|---:|---:|---:|---:|
| 1 | 1 | 0 | 1 |
| 9 | 10 | 7 | 2 |

**开发练习**　将比例改为 3333，比较一次存 101 与分五次存 1、1、3、5、91 的结果。Alice 共 33，Bob 共 68。对照测试中同一规则的两份合约。比例部署后不可修改。

## 04 · 线性解锁

运行 `npm run demo -- vesting`。阅读 [Vesting.sol](contracts/Vesting.sol)。

Owner 部署时注入 101，指定 Alice 受益，期限 100 秒。第 50 秒 Bob 触发 release，累计解锁向下取整为 50。Alice 提走后到期再取 51。最后一笔包含尾差。vested 是累计解锁额，released 是已经记入待领账户的累计额。尚可释放量为两者之差，已经可提的金额另查 credits。

**开发练习**　添加起始锁定期，先约定锁定期结束时补发累计份额还是从零起算。分别测试边界前一秒、恰好到期和后一秒。本例无提前撤销与追加拨款。

## 05 · 预付会员

运行 `npm run demo -- member`。阅读 [Membership.sol](contracts/Membership.sol)。

每份 5 wei、有效期 60 秒。Alice 连续两次 renew，第二次从已有截止时间起算。在截止当秒 active 返回 false。过期 30 秒后续费，新截止为当前块时间加 60 秒。三次费用合计 15，归商户领取。少付或多付都拒绝。

**开发练习**　界面以最新区块校正到期状态，倒计时仅用于展示。另测两位会员独立续期。此例只有用户主动付款，没有自动扣费授权、退款或服务端访问控制。

## 06 · 固定名单投票

运行 `npm run demo -- vote` 和 `npm run demo -- tie`。阅读 [Ballot.sol](contracts/Ballot.sol)。

部署时冻结 1 至 100 个不重复的非零地址。名单外的 Owner 不能投票。Alice 与 Bob 各投一次，不能改票。截止前读取 passed 会返回 open 错误。结束后只比较同意与反对票，平票不通过。

**开发练习**　若要求最低参与率，写清分母是名单人数还是已投人数。覆盖无人投、只投一票、恰好满足门槛。本例公开计票，不能用它表达匿名投票或一人一票。

## 07 · 证书签发与撤销

运行 `npm run demo -- cert`。阅读 [Certificate.sol](contracts/Certificate.sol)。

Owner 使用 ethers 的 id 对 UTF-8 样本文本计算 Keccak-256 摘要。issue 将状态 0 改为 1，revoke 将 1 改为 2。另一个摘要仍为 0。只有签发者可以更改状态。已撤销的摘要不可重新签发。

**开发练习**　为文件验证明确字节编码、版本和规范化方式。相同视觉内容但字节不同会得到不同摘要。链上状态只表达指定签发者的声明，不验证证书内容的真实性。不要提交个人信息或可直接猜出的敏感字段摘要。

## 08 · 免费活动票务

运行 `npm run demo -- ticket`。阅读 [Tickets.sol](contracts/Tickets.sol)。

容量为 1。Alice 预约后 Bob 无法占位。Alice 退位，Bob 补位。到开场时取消窗口关闭，只有主办方可以 checkIn。核销后状态为 Used，remaining 仍为 0。它表示未分配的名额，不能用来统计在场人数。

**开发练习**　为容量 2 设计断言，核对剩余名额、已预约人数、已核销人数之和。开场后不能再次预约。本例未处理付费、转赠或线下身份核验。

## 09 · 恒定乘积 AMM 报价

阅读 [AmmQuote.sol](contracts/AmmQuote.sol)。先运行内置对照，再传入四个整数。参数顺序为输入侧储备、输出侧储备、输入数量、手续费基点。两侧资产均使用各自最小单位。

```sh
npm run demo -- quote
npm run demo -- quote 10000 20000 1000 30
npm run demo -- quote 10000 20000 1000 0
```

```text
net = amountIn × (10000 − feeBps)
amountOut = floor(net × reserveOut / (reserveIn × 10000 + net))
```

第一组自定义报价返回 1813，第二组为 1818。差值 5 是输出侧整数差额，输入侧 30 bps 即 0.30%。先保留缩放量再除，避免过早截断。储备与输入量受 uint112 限制，乘法前扩至 uint256。零储备、无效费率或向下取整为零会拒绝。

**开发练习**　固定储备与费率，把输入从 1000 改成 2000，观察输出为何没有翻倍。合约仅计算单池理论值，不接收资产、不读取真实储备，也不执行兑换。

## 该如何读懂资金流

| 场景 | 尚未记为待领款的部分 |
|---|---|
| 众筹 | 达标放款前的全部出资，或失败后尚未办理退款的出资 |
| 竞拍 | 未结算的最高出价 |
| 线性解锁 | grant 减 released，含已到期但未触发 release 的金额 |
| 分账、会员 | 本例每笔收入立即入账，无额外冻结部分 |

在这些受控实验里，合约余额等于未记账部分加 totalCredits。提现时先扣账后转出，转出失败则整笔回滚。真实系统还要考虑额外转入、收款地址能否接收、权限恢复、升级策略等因素。代码仅供本地学习，未作生产审计。
