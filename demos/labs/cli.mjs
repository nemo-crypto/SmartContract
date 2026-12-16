import { labs } from './scenarios.mjs';
import { runLab } from './runtime.mjs';

async function main([key = 'list', ...args]) {
  if (key === 'quote' && args.length) {
    if (args.length !== 4 || args.some((x) => !/^\d+$/.test(x)))
      throw new Error(
        '用法 npm run demo -- quote <输入储备> <输出储备> <输入量> <费率bps>，均为非负整数',
      );
    const values = args.map(BigInt);
    if (values.slice(0, 3).some((v) => v === 0n || v >= 2n ** 112n) || values[3] >= 10000n)
      throw new Error('储备和输入量必须为正 uint112，费率为 0 至 9999 bps');
    return runLab(
      {
        contract: 'AmmQuote',
        async play({ deploy }) {
          const c = await deploy();
          const out = await c.quote(...values);
          console.log('amountOut = ' + out + ' （输出资产最小单位）');
        },
      },
      console.log,
    );
  }
  if (args.length) throw new Error('只有 quote 支持额外参数');
  if (key === 'list') {
    console.log('用法  npm run demo -- <场景名或 all>');
    for (const l of labs) console.log(l.key.padEnd(10), l.title);
    console.log('自定义报价  npm run demo -- quote 10000 20000 1000 30');
    return;
  }
  const selected = labs.filter((l) => key === 'all' || l.key === key);
  if (!selected.length) throw new Error('未知场景 ' + key + '，运行 npm run demo 查看列表');
  for (const l of selected) {
    console.log('\n▶ ' + l.key + ' · ' + l.title);
    await runLab(l, console.log);
    console.log('✓ 状态与预期一致');
  }
}
try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error.reason ?? error.message);
  process.exitCode = 1;
}
