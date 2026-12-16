import assert from 'node:assert/strict';
import { id } from 'ethers';

async function claim(c, user, expected, ctx) {
  const before = await ctx.balance(c);
  const total = await c.totalCredits();
  assert.equal(await c.credits(user.address), expected);
  const receipt = await ctx.send(c.connect(user).withdraw());
  assert.deepEqual([...receipt.logs[0].args], [user.address, expected]);
  assert.equal(await c.credits(user.address), 0n);
  assert.equal(await c.totalCredits(), total - expected);
  assert.equal(await ctx.balance(c), before - expected);
  await ctx.reject(c.connect(user).withdraw.staticCall(), 'no credit');
}
export const labs = [
  {
    key: 'goal',
    contract: 'Campaign',
    title: '众筹刚好达标，第三方触发放款',
    async play(ctx) {
      const { owner, alice, bob, guest, deploy, send, reject, next, balance } = ctx;
      const c = await deploy(100, 60);
      await send(c.connect(alice).pledge({ value: 40n }));
      await send(c.connect(bob).pledge({ value: 60n }));
      await reject(c.release.staticCall(), 'open');
      await next(await c.end());
      await send(c.connect(guest).release({ gasLimit: 300000 }));
      await reject(c.release.staticCall(), 'not releasable');
      await reject(c.connect(alice).refund.staticCall(), 'not refundable');
      await claim(c, owner, 100n, ctx);
      assert.equal(await balance(c), 0n);
    },
  },
  {
    key: 'refund',
    contract: 'Campaign',
    title: '众筹未达标，多次出资合并退款',
    async play(ctx) {
      const { alice, bob, deploy, send, reject, mine, balance } = ctx;
      const c = await deploy(100, 60);
      for (const [u, v] of [
        [alice, 25],
        [alice, 15],
        [bob, 59],
      ])
        await send(c.connect(u).pledge({ value: v }));
      await mine(await c.end());
      await reject(c.pledge.staticCall({ value: 1 }), 'closed');
      await reject(c.release.staticCall(), 'not releasable');
      await send(c.connect(alice).refund());
      await reject(c.connect(alice).refund.staticCall(), 'no pledge');
      await claim(c, alice, 40n, ctx);
      assert.equal(await balance(c), 59n);
      await send(c.connect(bob).refund());
      await claim(c, bob, 59n, ctx);
      assert.equal(await balance(c), 0n);
    },
  },
  {
    key: 'auction',
    contract: 'Auction',
    title: '竞拍超价，原领先者独立退款',
    async play(ctx) {
      const { owner, alice, bob, deploy, send, reject, mine, balance } = ctx;
      const c = await deploy(60);
      await reject(c.bid.staticCall({ value: 12 }), 'seller');
      await send(c.connect(alice).bid({ value: 10 }));
      await reject(c.connect(bob).bid.staticCall({ value: 10 }), 'low bid');
      await send(c.connect(bob).bid({ value: 15 }));
      assert.equal(await c.leader(), bob.address);
      assert.equal(await balance(c), 25n);
      await claim(c, alice, 10n, ctx);
      await mine(await c.end());
      await reject(c.connect(alice).bid.staticCall({ value: 20 }), 'closed');
      await send(c.settle());
      await reject(c.settle.staticCall(), 'not ready');
      await claim(c, owner, 15n, ctx);
      assert.equal(await balance(c), 0n);
    },
  },
  {
    key: 'split',
    contract: 'Splitter',
    title: '创作者分账，跨笔结转取整尾差',
    async play(ctx) {
      const { alice, bob, deploy, send, reject, balance } = ctx;
      const c = await deploy(alice.address, bob.address, 7000);
      await reject(c.deposit.staticCall(), 'empty');
      await send(c.deposit({ value: 1 }));
      await claim(c, bob, 1n, ctx);
      await send(c.deposit({ value: 9 }));
      assert.equal(await c.received(), 10n);
      await claim(c, alice, 7n, ctx);
      await claim(c, bob, 2n, ctx);
      assert.equal(await balance(c), 0n);
    },
  },
  {
    key: 'vesting',
    contract: 'Vesting',
    title: '线性解锁，中途领取与末期尾款',
    async play(ctx) {
      const { alice, bob, deploy, send, reject, mine, balance } = ctx;
      const c = await deploy(alice.address, 100, { value: 101 });
      const start = await c.start();
      await reject(c.release.staticCall(), 'nothing vested');
      await ctx.next(start + 50n);
      await send(c.connect(bob).release({ gasLimit: 300000 }));
      assert.equal(await c.released(), 50n);
      await claim(c, alice, 50n, ctx);
      await mine(start + 100n);
      assert.equal(await c.vested(), 101n);
      await send(c.release());
      await claim(c, alice, 51n, ctx);
      await reject(c.release.staticCall(), 'nothing vested');
      assert.equal(await balance(c), 0n);
    },
  },
  {
    key: 'member',
    contract: 'Membership',
    title: '会员续期，过期后按当前时间重算',
    async play(ctx) {
      const { owner, alice, deploy, send, reject, mine, balance } = ctx;
      const c = await deploy(5, 60);
      const renew = () => send(c.connect(alice).renew({ value: 5 }));
      await reject(c.renew.staticCall({ value: 4 }), 'wrong fee');
      await renew();
      const first = await c.expires(alice.address);
      await renew();
      assert.equal(await c.expires(alice.address), first + 60n);
      await mine(first + 60n);
      assert.equal(await c.active(alice.address), false);
      await ctx.next(first + 90n);
      await send(c.connect(alice).renew({ value: 5, gasLimit: 300000 }));
      assert.equal(await c.expires(alice.address), first + 150n);
      assert.equal(await c.active(alice.address), true);
      await claim(c, owner, 15n, ctx);
      assert.equal(await balance(c), 0n);
    },
  },
  ...[true, false].map((pass) => ({
    key: pass ? 'vote' : 'tie',
    contract: 'Ballot',
    title: pass ? '名单投票，多数通过' : '名单投票，平票不通过',
    async play({ alice, bob, deploy, send, reject, mine, log }) {
      const c = await deploy([alice.address, bob.address], 60);
      await reject(c.vote.staticCall(true), 'not eligible');
      await send(c.connect(alice).vote(true));
      await reject(c.connect(alice).vote.staticCall(false), 'not eligible');
      await send(c.connect(bob).vote(pass));
      await reject(c.passed(), 'open');
      await mine(await c.end());
      await reject(c.connect(alice).vote.staticCall(true), 'closed');
      assert.equal(await c.passed(), pass);
      log('是否通过 · ' + pass);
    },
  })),
  {
    key: 'cert',
    contract: 'Certificate',
    title: '证书签发、验证和永久撤销',
    async play({ alice, deploy, send, reject }) {
      const c = await deploy();
      const digest = id('demo:certificate:001');
      await reject(c.connect(alice).issue.staticCall(digest), 'issuer only');
      await send(c.issue(digest));
      assert.equal(await c.status(digest), 1n);
      assert.equal(await c.status(id('demo:certificate:002')), 0n);
      await reject(c.connect(alice).revoke.staticCall(digest), 'issuer only');
      await send(c.revoke(digest));
      assert.equal(await c.status(digest), 2n);
      await reject(c.issue.staticCall(digest), 'invalid digest');
      await reject(c.revoke.staticCall(digest), 'not valid');
    },
  },
  {
    key: 'ticket',
    contract: 'Tickets',
    title: '活动预约、退位、补位与核销',
    async play({ alice, bob, deploy, send, reject, mine }) {
      const c = await deploy(1, 60);
      await send(c.connect(alice).reserve());
      await reject(c.connect(bob).reserve.staticCall(), 'unavailable');
      await send(c.connect(alice).cancel());
      await send(c.connect(bob).reserve());
      await reject(c.checkIn.staticCall(bob.address), 'invalid ticket');
      await mine(await c.opens());
      await reject(c.connect(bob).cancel.staticCall(), 'cannot cancel');
      await reject(c.connect(bob).checkIn.staticCall(bob.address), 'organizer only');
      await send(c.checkIn(bob.address));
      await reject(c.checkIn.staticCall(bob.address), 'invalid ticket');
      assert.equal(await c.state(bob.address), 2n);
      assert.equal(await c.remaining(), 0n);
    },
  },
  {
    key: 'quote',
    contract: 'AmmQuote',
    title: '恒定乘积报价，手续费与向下取整',
    async play({ deploy, reject, log }) {
      const c = await deploy();
      const result = await c.quote(10000, 20000, 1000, 30);
      assert.equal(result, 1813n);
      assert.equal(await c.quote(10000, 20000, 1000, 0), 1818n);
      log('输入 1000，30 bps 输出 ' + result + '，零费率输出 1818');
      await reject(c.quote(10000, 1, 1, 0), 'dust');
      await reject(c.quote(0, 1, 1, 0), 'empty input');
      await reject(c.quote(1, 1, 1, 10000), 'invalid fee');
      const max = 2n ** 112n - 1n;
      assert.equal(await c.quote(max, max, max, 0), max / 2n);
    },
  },
];
