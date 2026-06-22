const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const path = require('path');
const { ethers } = require('ethers');
const killPort = require('kill-port');

require('dotenv').config();

const app = express();
const PORT = parseInt(process.env.PORT, 10) || 3001;

const checkPort = async (port, maxPort = 65535) => {

    if (port > maxPort) {
        throw new Error("No available ports found");
    }

    try {
        await killPort(port, "tcp");
        await killPort(port, "udp");
        return port;
    } catch (err) {
        return checkPort(port + 1, maxPort);
    }
};

(async () => {
    const safePort = await checkPort(PORT);
    const getPort = (await import('get-port')).default; // dynamic import
    const final_port = await getPort({ port: safePort });

    console.log(`Port ${final_port} is free. Ready to start server.`);

    // Middleware
    app.use(cors({ origin: `http://localhost:${final_port}` }));
    app.use(express.json());
    app.use(morgan('dev'));

    // Routes
    app.use('/api/items', require('./routes/items'));
    app.use('/api/stats', require('./routes/stats'));

    require('./config/dbHandler.js').connect();

    /**
     * @route    GET /api/weth-api-test
     * @desc     Fetches live data from the WETH (Wrapped Ether) contract on Ethereum mainnet
     *           using ethers.js. Returns name, symbol, decimals, and total supply.
     * @author   Paul H
     * @access   public
     * @returns  {JSON} { contract, network, name, symbol, decimals, totalSupply }
     * @throws   500 on RPC failure or network error
     *
     * @example
     * curl http://localhost:3001/api/weth-api-test
     * // { "contract": "0xC02aaA39b...", "name": "Wrapped Ether", "symbol": "WETH", ... }
     */
    app.get('/api/weth-api-test', async (req, res) => {
        const WETH_ADDRESS = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2';
        const RPC_URL = process.env.ETH_RPC_URL || 'https://ethereum.publicnode.com';

        const ERC20_ABI = [
            'function name() view returns (string)',
            'function symbol() view returns (string)',
            'function decimals() view returns (uint8)',
            'function totalSupply() view returns (uint256)',
        ];

        try {
            const provider = new ethers.JsonRpcProvider(RPC_URL, 1, { staticNetwork: true });
            const contract = new ethers.Contract(WETH_ADDRESS, ERC20_ABI, provider);

            const [name, symbol, decimals, totalSupplyRaw, balanceRaw] = await Promise.all([
                contract.name(),
                contract.symbol(),
                contract.decimals(),
                contract.totalSupply(),
                provider.getBalance(WETH_ADDRESS),
            ]);

            const totalSupply = `${ethers.formatUnits(totalSupplyRaw, decimals)} ${symbol}`;
            const balance = `${ethers.formatEther(balanceRaw)} ETH`;

            const result = {
                contract: WETH_ADDRESS,
                network: 'Ethereum Mainnet',
                name,
                symbol,
                decimals: Number(decimals),
                totalSupply,
                balance,
            };

            console.log('[WethApiTest] Contract data fetched:', result);
            res.json(result);
        } catch (err) {
            console.error('[WethApiTest] Error:', err.message);
            res.status(500).json({ error: 'Failed to fetch contract data', details: err.message });
        }
    });

    // Serve static files in production
    if (process.env.NODE_ENV === 'production') {
        app.use(express.static('client/build'));
        app.get('*', (req, res) => {
            res.sendFile(path.resolve(__dirname, 'client', 'build', 'index.html'));
        });
    }

    // Start server
    app.listen(final_port, () => {
        console.log(`Backend running on http://localhost:${final_port}`);
    });
})();