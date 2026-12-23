import test from 'node:test';
import assert from 'node:assert/strict';
import { network } from 'hardhat';
import { BrowserProvider, ContractFactory, ZeroAddress, parseEther } from 'ethers';

// 交易广播成功不代表执行成功：负向用例必须等待收据中的回滚结果。
async function rejects(action) {
  await assert.rejects(
    async () => {
      const result = await action();
      await (result.deploymentTransaction?.() ?? result).wait();
    },
    { code: 'CALL_EXCEPTION' },
  );
}
export function workflowTests(name, artifact) {
  const price = parseEther('1');
  async function fixture(t, duration = 3600) {
    // 确定性临时账户仅存在内存，不连接 RPC、不读取真实钱包。
    const connection = await network.create('escrow');
    const rpc = connection.provider;
    const provider = new BrowserProvider(rpc, undefined, { cacheTimeout: -1 });
    provider.pollingInterval = 10;
    t.after(async () => {
      provider.destroy();
      await connection.close();
    });
    const [buyer, seller, arbiter, stranger] = await Promise.all(
      [0, 1, 2, 3].map((i) => provider.getSigner(i)),
    );
    const factory = new ContractFactory(artifact.abi, artifact.bytecode, buyer);
    const escrow = await factory.deploy(
      await seller.getAddress(),
      await arbiter.getAddress(),
      price,
      duration,
    );
    await escrow.waitForDeployment();
    const send = async (promise) => (await promise).wait();
    const balance = () => provider.getBalance(escrow.target);
    return { rpc, buyer, seller, arbiter, stranger, escrow, send, balance, factory };
  }
  test(`${name}: 公开读取订单条款`, async (t) => {
    const duration = 3600;
    const { rpc, buyer, seller, arbiter, escrow } = await fixture(t, duration);
    const receipt = await escrow.deploymentTransaction().wait();
    const block = await rpc.request({
      method: 'eth_getBlockByNumber',
      params: [`0x${receipt.blockNumber.toString(16)}`, false],
    });
    assert.equal(await escrow.buyer(), buyer.address);
    assert.equal(await escrow.seller(), seller.address);
    assert.equal(await escrow.arbiter(), arbiter.address);
    assert.equal(await escrow.price(), price);
    assert.equal(await escrow.deadline(), BigInt(block.timestamp) + BigInt(duration));
    assert.equal(await escrow.status(), 0n);
  });
  test(`${name}: 付款 → 交付 → 买方确认 → 卖方提现`, async (t) => {
    const { escrow: e, buyer, seller, send, balance } = await fixture(t);
    const funded = await send(e.fund({ value: price }));
    const transition = funded.logs[0];
    assert.equal(transition.fragment.name, 'Transition');
    assert.deepEqual([...transition.args], [1n, await buyer.getAddress()]);
    assert.equal(await balance(), price);
    await send(e.connect(seller).deliver());
    await send(e.confirm());
    assert.equal(await e.status(), 3n);
    assert.equal(await e.credits(await seller.getAddress()), price);
    const paid = await send(e.connect(seller).withdraw());
    assert.equal(paid.logs[0].fragment.name, 'Withdrawn');
    assert.deepEqual([...paid.logs[0].args], [await seller.getAddress(), price]);
    assert.equal(await balance(), 0n);
    assert.equal(await e.credits(await seller.getAddress()), 0n);
    await rejects(() => e.connect(seller).withdraw());
    await rejects(() => e.confirm());
  });
  test(`${name}: 错误金额、越权与重复付款被拒绝且余额不变`, async (t) => {
    const { escrow: e, stranger, seller, send, balance } = await fixture(t);
    await rejects(() => e.connect(stranger).fund({ value: price }));
    await rejects(() => e.fund({ value: price - 1n }));
    await rejects(() => e.confirm());
    assert.equal(await balance(), 0n);
    await send(e.fund({ value: price }));
    await rejects(() => e.fund({ value: price }));
    await rejects(() => e.connect(stranger).deliver());
    await rejects(() => e.cancel());
    await send(e.connect(seller).deliver());
    await rejects(() => e.connect(stranger).confirm());
    assert.equal(await balance(), price);
    assert.equal(await e.status(), 2n);
  });
  test(`${name}: 交付超时退款，禁止过期交付`, async (t) => {
    const { rpc, escrow: e, buyer, seller, send, balance } = await fixture(t, 60);
    await send(e.fund({ value: price }));
    // 指定下一个区块的时间，显式给 gas 以验证已上链的失败交易。
    await rpc.request({
      method: 'evm_setNextBlockTimestamp',
      params: [Number(await e.deadline())],
    });
    await rejects(() => e.connect(seller).deliver({ gasLimit: 200_000 }));
    assert.equal(await e.status(), 1n);
    assert.equal(await balance(), price);
    await send(e.cancel());
    assert.equal(await e.status(), 4n);
    assert.equal(await e.credits(await buyer.getAddress()), price);
    await send(e.withdraw());
    assert.equal(await balance(), 0n);
  });
  for (const release of [true, false])
    test(`${name}: 争议仲裁${release ? '放款' : '退款'}`, async (t) => {
      const { escrow: e, buyer, seller, arbiter, stranger, send, balance } = await fixture(t);
      await send(e.fund({ value: price }));
      await send(e.connect(seller).deliver());
      await rejects(() => e.connect(stranger).dispute());
      await send(e.connect(release ? seller : buyer).dispute());
      await rejects(() => e.confirm());
      await rejects(() => e.resolve(release));
      await send(e.connect(arbiter).resolve(release));
      const recipient = release ? seller : buyer;
      assert.equal(await e.status(), release ? 3n : 4n);
      assert.equal(await e.credits(await recipient.getAddress()), price);
      const other = release ? buyer : seller;
      assert.equal(await e.credits(await other.getAddress()), 0n);
      await rejects(() => e.connect(other).withdraw());
      await send(e.connect(recipient).withdraw());
      assert.equal(await balance(), 0n);
      await rejects(() => e.connect(arbiter).resolve(release));
    });
  test(`${name}: 未付款订单取消及无效角色拒绝`, async (t) => {
    const { escrow: e, buyer, arbiter, factory, send } = await fixture(t);
    await send(e.cancel());
    assert.equal(await e.status(), 4n);
    await rejects(() => e.fund({ value: price }));
    const buyerAddress = await buyer.getAddress();
    const arbiterAddress = await arbiter.getAddress();
    await rejects(() => factory.deploy(buyerAddress, arbiterAddress, price, 3600));
  });

  test(`${name}: 角色、价格与时长边界`, async (t) => {
    const { factory, buyer, seller, arbiter } = await fixture(t, 30 * 86400);
    const [b, s, a] = await Promise.all([buyer, seller, arbiter].map((x) => x.getAddress()));
    for (const args of [
      [ZeroAddress, a, price, 60],
      [s, ZeroAddress, price, 60],
      [s, b, price, 60],
      [s, s, price, 60],
      [s, a, 0n, 60],
      [s, a, price, 0],
      [s, a, price, 30 * 86400 + 1],
    ]) {
      await rejects(() => factory.deploy(...args));
    }
  });
  test(`${name}: 恰好到期不可付款，失败后仍可取消`, async (t) => {
    const { rpc, escrow: e, send, balance } = await fixture(t);
    await rpc.request({
      method: 'evm_setNextBlockTimestamp',
      params: [Number(await e.deadline())],
    });
    await rejects(() => e.fund({ value: price, gasLimit: 200_000 }));
    assert.equal(await e.status(), 0n);
    assert.equal(await balance(), 0n);
    await send(e.cancel());
    assert.equal(await e.status(), 4n);
  });
  test(`${name}: 到期前一秒可交付，逾期后不能撤销已交付的订单`, async (t) => {
    const { rpc, escrow: e, seller, send, balance } = await fixture(t);
    await send(e.fund({ value: price }));
    await rpc.request({
      method: 'evm_setNextBlockTimestamp',
      params: [Number(await e.deadline()) - 1],
    });
    await send(e.connect(seller).deliver({ gasLimit: 200_000 }));
    await rejects(() => e.cancel({ gasLimit: 200_000 }));
    assert.equal(await e.status(), 2n);
    await send(e.confirm());
    assert.equal(await e.credits(await seller.getAddress()), price);
    assert.equal(await balance(), price);
  });
  test(`${name}: 恰好到期可退款，退款后不能再结算`, async (t) => {
    const { rpc, escrow: e, buyer, seller, send, balance } = await fixture(t);
    await send(e.fund({ value: price }));
    await rpc.request({
      method: 'evm_setNextBlockTimestamp',
      params: [Number(await e.deadline())],
    });
    await send(e.cancel({ gasLimit: 200_000 }));
    await rejects(() => e.cancel());
    await rejects(() => e.confirm());
    assert.equal(await e.credits(await buyer.getAddress()), price);
    assert.equal(await e.credits(await seller.getAddress()), 0n);
    await send(e.withdraw());
    assert.equal(await balance(), 0n);
  });

  test(`${name}: 仲裁前托管不产生可提现额度，裁决只释放一次`, async (t) => {
    const { escrow: e, buyer, seller, arbiter, balance, send } = await fixture(t);
    async function checkLedger(status, buyerCredit, sellerCredit) {
      assert.equal(await e.status(), status);
      assert.equal(await e.credits(buyer.address), buyerCredit);
      assert.equal(await e.credits(seller.address), sellerCredit);
      assert.equal(await balance(), price);
    }
    await send(e.fund({ value: price }));
    await checkLedger(1n, 0n, 0n);
    await send(e.connect(seller).deliver());
    await checkLedger(2n, 0n, 0n);
    await send(e.connect(seller).dispute());
    await rejects(() => e.withdraw());
    await rejects(() => e.connect(seller).withdraw());
    await checkLedger(5n, 0n, 0n);
    await send(e.connect(arbiter).resolve(false));
    await rejects(() => e.connect(arbiter).resolve(true));
    await checkLedger(4n, price, 0n);
    await send(e.withdraw());
    assert.equal(await e.credits(buyer.address), 0n);
    assert.equal(await balance(), 0n);
  });
}
