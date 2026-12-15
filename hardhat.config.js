// 仅用于进程内 EVM。编译器由测试直接调用，不下载 Hardhat 编译器。
export default {
  networks: {
    escrow: {
      type: 'edr-simulated',
      chainType: 'l1',
      hardfork: 'shanghai',
      throwOnTransactionFailures: false,
    },
  },
};
