import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEther as eth } from 'ethers';
import { compile } from './compile.mjs';
import { deploy, send, withPool } from './defi.mjs';

const probeArtifact = compile(new URL('./Probe.sol', import.meta.url)).Probe;

function poolError(pool, name) {
  return { code: 'CALL_EXCEPTION', data: pool.interface.encodeErrorResult(name, []) };
}

test('DeFi: 两位存款人按份额分配闪电贷费用，全部赎回后池子清零', () =>
  withPool(async ({ alice, bob, pool, borrower, provider }) => {
    await send(pool.deposit(eth('3'), { value: eth('3') }));
    await send(pool.connect(bob).deposit(eth('1'), { value: eth('1') }));
    await send(borrower.borrow(eth('2'), { value: eth('0.002') }));
    assert.equal(await provider.getBalance(borrower.target), 0n);
    assert.equal(await pool.totalAssets(), eth('4.002'));
    for (const [owner, amount] of [
      [alice, '3.0015'],
      [bob, '1.0005'],
    ]) {
      const before = await provider.getBalance(owner.address);
      const tx = await send(
        pool.connect(owner).redeem(await pool.sharesOf(owner.address), eth(amount)),
      );
      assert.equal(await provider.getBalance(owner.address), before + eth(amount) - tx.fee);
    }
    assert.equal(await pool.totalShares(), 0n);
    assert.equal(await pool.totalAssets(), 0n);
    assert.equal(await provider.getBalance(pool.target), 0n);
  }));

test('DeFi: 后入池按净值计价，检查舍入、最低输出和份额所有权', () =>
  withPool(async ({ bob, pool, borrower }) => {
    await send(pool.deposit(0, { value: 1000n }));
    assert.equal(await pool.flashFee(1001n), 2n);
    await send(borrower.borrow(1n, { value: 1n }));
    const other = pool.connect(bob);
    await assert.rejects(other.redeem.staticCall(1, 0), poolError(pool, 'InvalidAmount'));
    await assert.rejects(
      other.deposit.staticCall(0, { value: 1n }),
      poolError(pool, 'BelowMinimum'),
    );
    await assert.rejects(
      other.deposit.staticCall(1001, { value: 1001n }),
      poolError(pool, 'BelowMinimum'),
    );
    await send(other.deposit(1000, { value: 1001n }));
    assert.equal(await pool.sharesOf(bob.address), 1000n);
    await assert.rejects(other.redeem.staticCall(1000, 1002), poolError(pool, 'BelowMinimum'));
    await send(other.redeem(500, 500));
    assert.equal(await pool.totalAssets(), 1502n);
    assert.equal(await pool.totalShares(), 1500n);
  }));

test('DeFi: 超额借款、错误费用和外部直接调用回调被拒绝', () =>
  withPool(async ({ pool, borrower }) => {
    await assert.rejects(
      borrower.borrow.staticCall(1, { value: 1 }),
      poolError(pool, 'InvalidAmount'),
    );
    await assert.rejects(borrower.borrow.staticCall(1), /incorrect fee/);
    await assert.rejects(borrower.onFlashLoan.staticCall(0), /only vault/);
  }));

test('DeFi: 少还费用或回调存款均整笔回滚，之后仍可借款', () =>
  withPool(async ({ trader, pool, provider, borrower }) => {
    const probe = await deploy(probeArtifact, trader);
    await send(pool.deposit(0, { value: 1000n }));
    for (const [asDeposit, reason] of [
      [false, 'InsufficientRepayment'],
      [true, 'Busy'],
    ]) {
      const args = [pool.target, 1000n, asDeposit];
      await assert.rejects(probe.run.staticCall(...args, { value: 1 }), poolError(pool, reason));
      await assert.rejects(send(probe.run(...args, { value: 1, gasLimit: 300000 })), {
        code: 'CALL_EXCEPTION',
      });
      assert.equal(await provider.getBalance(pool.target), 1000n);
      assert.equal(await pool.totalAssets(), 1000n);
      assert.equal(await pool.totalShares(), 1000n);
      assert.equal(await pool.sharesOf(probe.target), 0n);
    }
    await send(borrower.borrow(1000n, { value: 1 }));
    assert.equal(await pool.totalAssets(), 1001n);
  }));

test('DeFi: 意外余额不抬高份额价格，也不能抵扣贷款费用', () =>
  withPool(async ({ alice, bob, pool, provider }) => {
    await send(pool.deposit(0, { value: 1000n }));
    await assert.rejects(
      provider.call({ from: alice.address, to: pool.target, value: 1n }),
      poolError(pool, 'InvalidAmount'),
    );
    // 只在内存链中模拟额外到账的 24 wei。
    await provider.send('hardhat_setBalance', [pool.target, '0x400']);
    await send(pool.connect(bob).deposit(1000, { value: 1000n }));
    assert.equal(await pool.totalShares(), 2000n);
    assert.equal(await pool.totalAssets(), 2000n);
    const probe = await deploy(probeArtifact, alice);
    await assert.rejects(
      probe.run.staticCall(pool.target, 1000n, false),
      poolError(pool, 'InsufficientRepayment'),
    );
    assert.equal(await provider.getBalance(pool.target), 2024n);
  }));
