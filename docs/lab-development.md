# 从读懂一个用例到实现新业务

[场景索引](../demos/labs/README.md) · [运行环境](../demos/labs/runtime.mjs) · [业务断言](../demos/labs/scenarios.mjs) · [边界测试](../demos/evm-tests/labs.test.mjs)

## 本地工具如何协作

从项目根目录运行 npm 命令。Node.js 24 加载 ESM 脚本，solc-js 从 demos/labs/contracts 读取源码，用 Shanghai 目标生成 ABI 和字节码。Hardhat 的 escrow 网络按实验创建，ethers 负责部署、切换调用角色和读取回执。实验之间不共享账户余额和区块时间。

- cli.mjs 处理命令行和自定义报价，scenarios.mjs 定义每个场景的 key、contract、title 和 play。
- runtime.mjs 按文件名与同名合约寻找产物。一次进程只编译一次。新增的源码文件会一起编译，先修复编译报错再检查业务断言。
- labs.test.mjs 将菜单中的每个 play 注册为 Node 测试，并独立覆盖构造参数和边界。CI 的 test:evm 通过文件匹配自动包含它。
- 原有 DeliveryEscrow 与 Vyper 仍共用 workflow.mjs。Rust 与 Move 分别保留状态机和资源账本路径。新增的九类应用目前只提供 Solidity 实现。

## 动手一：独立编写 ethers 调用

先执行 `npm ci --ignore-scripts`。下面的完整命令可在仓库根目录粘贴执行。Alice 付款，Owner 查看收入并领取。脚本不需要填写地址或密钥。

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { runLab } from './demos/labs/runtime.mjs';

await runLab({
  contract: 'Membership',
  async play({ owner, alice, deploy, send, balance }) {
    const pass = await deploy(5n, 60);
    const tx = pass.connect(alice).renew({ value: 5n });
    const receipt = await send(tx);
    assert.equal(receipt.status, 1);
    assert.equal(await pass.active(alice.address), true);
    assert.equal(await pass.credits(owner.address), 5n);
    await send(pass.withdraw());
    assert.equal(await balance(pass), 0n);
  },
}, console.log);
JS
```

预期看到 Credited、Renewed 和 Withdrawn。部署后的默认签名者是 Owner。connect 返回绑定其他签名者的调用对象，不会更改原对象。读取 active 不发送交易，renew 与 withdraw 需要回执。

## 动手二：添加一条失败测试

将下面的测试放到 demos/evm-tests/labs.test.mjs 末尾。文件已经引入 test、assert 和 runLab。

```js
test('会员多付时没有产生权限或收入', () =>
  runLab({
    contract: 'Membership',
    async play({ alice, owner, deploy, reject, balance }) {
      const pass = await deploy(5n, 60);
      await reject(pass.connect(alice).renew.staticCall({ value: 6n }), 'wrong fee');
      assert.equal(await pass.expires(alice.address), 0n);
      assert.equal(await pass.credits(owner.address), 0n);
      assert.equal(await balance(pass), 0n);
    },
  }));
```

```sh
node --test --test-name-pattern='会员' demos/evm-tests/labs.test.mjs
```

staticCall 检查模拟结果和具体拒绝原因，不会写状态。要验证矿工实际打包失败后的余额，参考 Campaign 截止当秒测试。使用 next 设置下一块时间，显式传 gasLimit 跳过预估，等 tx.wait() 抛出异常，核对 receipt.status 为 0，再读链上状态。两个测试回答不同的问题。

## 动手三：新增一个业务场景

以分期拨款为练习题。先写业务表，再动代码。

| 角色与动作 | 前置条件 | 成功结果 | 拒绝路径 |
|---|---|---|---|
| 客户存入 | 还未启动，足额付款 | 冻结 101 | 少付、重复付款 |
| 客户批准第一期 | 已启动、未批准 | 给承包方记 40 | 非客户、重复批准 |
| 客户批准第二期 | 第一期已批准 | 给承包方记 61 | 跳步、重复批准 |
| 承包方提现 | 有待领款 | 领取当前全部额度 | 无余额、重复提现 |

1. 在 demos/labs/contracts/Milestones.sol 定义同名合约。若沿用待领款模式，可导入 ./Credits.sol。定义谁能改变状态和每次触发的事件。明确逾期、争议与取消策略后再扩展练习。
2. 在 scenarios.mjs 的 labs 数组加入唯一 key、title、contract 和异步 play。正常流程核对关键中间状态，失败流程断言明确原因。不要只打印交易哈希。
3. 对照两种领取次序，分别在每期领款及最后一次领完。两条路径累计都应是 101。额外边界测试放在 labs.test.mjs。只有做四语言同题对照时才扩展原托管测试。
4. 更新场景索引，写清执行参数、期望收款人和仍未覆盖的业务规则。运行以下检查。

```sh
npm run demo -- all
npm run test:labs
npm test
npm run format:check
git diff --check
```

## 从脚本接入应用时的接口设计

| 调用环节 | 应用侧处理 |
|---|---|
| 读数据 | 以网络、合约地址和账户区分缓存。先读 end、credits 或 expires，再决定按钮状态。区块时间决定是否到期。 |
| 输入 | 这里的 5n 表示 5 wei。实际界面按对应资产精度做字符串转换。不要将 bigint 直接用 JSON.stringify 序列化，API 边界可使用十进制字符串。 |
| 确认 | 展示角色、合约、方法、金额和收款对象。模拟通过后仍需检查执行结果。签名前用户切换账户或网络时重建预览。 |
| 提交 | 区分拒签、已广播、确认、回滚和结果待查。保存当前网络与交易哈希。等待超时先查原交易，不自动重复提交。 |
| 刷新 | 按回执解析事件，再读取当前状态。区分放款记账和实际到账。账户余额变化还可能包括 gas，实验直接比较合约余额。 |

## 排错速查

| 表现 | 第一个检查点 |
|---|---|
| 找不到 hardhat、ethers 或 solc | 确认位于仓库根目录，检查 node -v 和锁文件安装结果 |
| 列表里找不到新场景 | 只放 Solidity 文件不会添加菜单，核对 labs 注册与 key 拼写 |
| 构造时找不到产物 | 检查文件名、合约名和场景 contract 大小写是否一致 |
| 时间比预期多一秒 | mine 会立即生成区块，next 仅指定下一块时间。要在精确时刻发送交易就用 next |
| 预期回滚却出现其他错误 | 区分参数编码、估算、静态调用和已广播回执。不要把任意异常当成预期拒绝 |
| Vyper 命令找不到 | 仅 test:evm 和 test:vyper 需要 Vyper。按 [Vyper 指南](../demos/vyper/README.md) 激活环境或设置 VYPER_BIN |
