import { parseEther, formatEther } from 'ethers';
import { send, withPool } from './defi.mjs';

await withPool(async ({ alice, bob, pool, borrower, provider }) => {
  async function report(step) {
    const balance = await provider.getBalance(pool.target);
    const shares = await pool.totalShares();
    console.log(step, '| 池内 ETH', formatEther(balance), '| 总份额', formatEther(shares));
  }
  await send(pool.deposit(0, { value: parseEther('3') }));
  await send(pool.connect(bob).deposit(0, { value: parseEther('1') }));
  await report('Alice 存入 3 ETH，Bob 存入 1 ETH');
  const amount = parseEther('2');
  const fee = await pool.flashFee(amount);
  await send(borrower.borrow(amount, { value: fee }));
  await report('借出并归还 2 ETH，收取 ' + formatEther(fee) + ' ETH');
  for (const [name, user] of [
    ['Alice', alice],
    ['Bob', bob],
  ]) {
    const receipt = await send(pool.connect(user).redeem(await pool.sharesOf(user.address), 0));
    const payout = receipt.logs[0].args.assets;
    await report(name + ' 赎回 ' + formatEther(payout) + ' ETH');
  }
});
