import assert from 'node:assert/strict';
import { ZeroAddress } from 'ethers';
import test from 'node:test';
import { labs } from '../labs/scenarios.mjs';
import { runLab } from '../labs/runtime.mjs';
for (const lab of labs) test(lab.key + ' · ' + lab.title, () => runLab(lab));

for (const [contract, args, reason] of [
  ['Campaign', [0, 60], 'invalid terms'],
  ['Auction', [0], 'invalid duration'],
  ['Splitter', [ZeroAddress, ZeroAddress, 5000], 'invalid roles'],
  ['Vesting', [ZeroAddress, 60, { value: 10 }], 'invalid grant'],
  ['Membership', [5, 0], 'invalid terms'],
  ['Ballot', [[], 60], 'invalid terms'],
  ['Tickets', [0, 60], 'invalid event'],
])
  test(contract + ' · 拒绝无效初始化参数', () =>
    runLab({ contract, play: ({ rejectDeployment }) => rejectDeployment(args, reason) }),
  );

test('Campaign · 截止当秒的失败交易不改变历史出资与余额', () =>
  runLab({
    contract: 'Campaign',
    async play({ deploy, next, send, balance, alice }) {
      const c = await deploy(10, 60);
      await send(c.connect(alice).pledge({ value: 9 }));
      await next(await c.end());
      await assert.rejects(
        async () => {
          const tx = await c.connect(alice).pledge({ value: 1, gasLimit: 200000 });
          await tx.wait();
        },
        (e) => e.code === 'CALL_EXCEPTION' && e.receipt?.status === 0,
      );
      assert.equal(await c.raised(), 9n);
      assert.equal(await c.pledged(alice.address), 9n);
      assert.equal(await balance(c), 9n);
    },
  }));
test('Splitter · 拆单不改变最终份额，每步累计负债等于余额', () =>
  runLab({
    contract: 'Splitter',
    async play({ deploy, send, alice, bob, balance, rejectDeployment }) {
      await rejectDeployment([alice.address, bob.address, 10000], 'invalid bps');
      const a = await deploy(alice.address, bob.address, 3333);
      const b = await deploy(alice.address, bob.address, 3333);
      for (const value of [1n, 1n, 3n, 5n, 91n]) {
        await send(a.deposit({ value }));
        assert.equal(await a.totalCredits(), await balance(a));
        assert.equal(
          (await a.credits(alice.address)) + (await a.credits(bob.address)),
          await a.received(),
        );
      }
      await send(b.deposit({ value: 101n }));
      for (const u of [alice, bob])
        assert.equal(await a.credits(u.address), await b.credits(u.address));
    },
  }));
test('Ballot · 拒绝重复登记同一投票人', () =>
  runLab({
    contract: 'Ballot',
    play: ({ alice, rejectDeployment }) =>
      rejectDeployment([[alice.address, alice.address], 60], 'invalid voter'),
  }));
test('Auction · 无人竞价时仍可正常结束', () =>
  runLab({
    contract: 'Auction',
    async play({ deploy, mine, send }) {
      const c = await deploy(60);
      await mine(await c.end());
      await send(c.settle());
      assert.equal(await c.settled(), true);
      assert.equal(await c.totalCredits(), 0n);
    },
  }));
