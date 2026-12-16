import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { BrowserProvider, ContractFactory } from 'ethers';
import { network } from 'hardhat';
import solc from 'solc';

let artifacts;
function compile() {
  const dir = new URL('./contracts/', import.meta.url);
  const sources = Object.fromEntries(
    readdirSync(dir)
      .filter((x) => x.endsWith('.sol'))
      .map((file) => [file, { content: readFileSync(new URL(file, dir), 'utf8') }]),
  );
  const output = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: 'Solidity',
        sources,
        settings: {
          evmVersion: 'shanghai',
          outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
        },
      }),
    ),
  );
  const errors = output.errors?.filter((x) => x.severity === 'error') ?? [];
  if (errors.length) throw new Error(errors.map((x) => x.formattedMessage).join('\n'));
  return output.contracts;
}

// 每个实验使用全新的本地链，CLI 与 node:test 共享同一套断言。
export async function runLab(lab, log = () => {}) {
  artifacts ??= compile();
  const conn = await network.create('escrow');
  const provider = new BrowserProvider(conn.provider, undefined, { cacheTimeout: -1 });
  provider.pollingInterval = 10;
  try {
    const [owner, alice, bob, guest] = await Promise.all(
      [0, 1, 2, 3].map((i) => provider.getSigner(i)),
    );
    const names = new Map(
      [owner, alice, bob, guest].map((u, i) => [u.address, ['Owner', 'Alice', 'Bob', 'Guest'][i]]),
    );
    const contract = artifacts[lab.contract + '.sol'][lab.contract];
    const factory = new ContractFactory(contract.abi, '0x' + contract.evm.bytecode.object, owner);
    const deploy = async (...args) => {
      const c = await factory.deploy(...args);
      await c.waitForDeployment();
      log('部署 ' + lab.contract + ' · ' + c.target);
      return c;
    };
    const send = async (tx) => {
      const receipt = await (await tx).wait();
      assert.equal(receipt.status, 1);
      log(
        '#' +
          receipt.blockNumber +
          ' ' +
          receipt.logs
            .map(
              (l) =>
                l.fragment?.name + '(' + [...l.args].map((v) => names.get(v) ?? v).join(', ') + ')',
            )
            .join(' '),
      );
      return receipt;
    };
    const reject = async (promise, reason) => {
      await assert.rejects(promise, { code: 'CALL_EXCEPTION', reason });
      log('按预期拒绝 · ' + reason);
    };
    const rejectDeployment = async (args, reason) => {
      const tx = await factory.getDeployTransaction(...args);
      await reject(provider.call({ ...tx, from: owner.address }), reason);
    };
    const balance = (c) => provider.getBalance(c.target);
    const next = async (time) =>
      conn.provider.request({ method: 'evm_setNextBlockTimestamp', params: [Number(time)] });
    const mine = async (time) => {
      await next(time);
      await conn.provider.request({ method: 'evm_mine', params: [] });
    };
    await lab.play({
      owner,
      alice,
      bob,
      guest,
      deploy,
      send,
      reject,
      rejectDeployment,
      balance,
      next,
      mine,
      log,
    });
  } finally {
    provider.destroy();
    await conn.close();
  }
}
