import { network } from 'hardhat';
import { BrowserProvider, ContractFactory } from 'ethers';
import { compile } from './compile.mjs';

const contracts = compile(new URL('../solidity/defi/FlashVault.sol', import.meta.url));

export async function deploy(artifact, signer, ...args) {
  const factory = new ContractFactory(artifact.abi, '0x' + artifact.evm.bytecode.object, signer);
  const contract = await factory.deploy(...args);
  return contract.waitForDeployment();
}

export async function send(transaction) {
  return (await transaction).wait();
}

export async function withPool(run) {
  const connection = await network.create('escrow');
  const provider = new BrowserProvider(connection.provider, undefined, { cacheTimeout: -1 });
  provider.pollingInterval = 10;
  try {
    const [alice, bob, trader] = await Promise.all([0, 1, 2].map((i) => provider.getSigner(i)));
    const pool = await deploy(contracts.FlashVault, alice);
    const borrower = await deploy(contracts.DemoBorrower, trader, pool.target);
    return await run({ alice, bob, trader, pool, borrower, provider });
  } finally {
    provider.destroy();
    await connection.close();
  }
}
