/**
 * Dyrak Racing - Main Game Server v2.0
 * Complete backend for browser game platform with all games
 */

const express = require('express');
const http = require('http');
const path = require('path');
const WebSocket = require('ws');

class GameServer {
    constructor() {
        this.app = express();
        this.setupMiddleware();
        this.setupRoutes();
        
        // Server state
        this.state = {
            connectedPlayers: new Map(),
            activeGames: {},
            saveSystem: {}
        };
    }
    
    setupMiddleware() {
        this.app.use(express.json());
        this.app.use(express.static(path.join(__dirname, '../public')));
        
        // CORS headers
        this.app.use((req, res, next) => {
            res.header('Access-Control-Allow-Origin', '*');
            res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
            res.header('Access-Control-Allow-Headers', 'Content-Type');
            next();
        });
    }
    
    setupRoutes() {
        // Health check
        this.app.get('/api/health', (req, res) => {
            res.json({
                status: 'online',
                server: 'Dyrak Racing Game Server',
                version: '2.0.0',
                uptime: process.uptime(),
                playersConnected: this.state.connectedPlayers.size,
                activeGames: Object.keys(this.state.activeGames).length
            });
        });
        
        // Get all available games
        this.app.get('/api/games', (req, res) => {
            const games = [
                { id: 'gta3', name: 'GTA III: Liberty City Stories', year: 2001 },
                { id: 'vicecity', name: 'GTA: Vice City', year: 2002 },
                { id: 'sa', name: 'GTA: San Andreas', year: 2004, dlc: ['Mission Pack', 'Survival Pack'] },
                { id: 'gtav', name: 'GTA IV: Liberté City', year: 2008, dlc: ['Lost and Damned', 'Ballad of Gay Tony', 'The Lost Pack'] }
            ];
            
            res.json({ games });
        });
        
        // Get game details
        this.app.get('/api/games/:id', (req, res) => {
            const gameId = req.params.id;
            
            let gameData;
            switch(gameId) {
                case 'sa':
                    gameData = {
                        id: 'sa',
                        name: 'GTA: San Andreas',
                        description: 'Carl Johnson returns to Liberty City and must reclaim what was lost...',
                        version: '2.0.0',
                        fileSize: '120MB',
                        rating: 5.0,
                        missions: 72,
                        characters: ['Carl Johnson'],
                        vehicles: 120,
                        mapSize: '38km²',
                        features: [
                            'Largest open world ever made',
                            '3 cities to explore (Los Santos, San Fierro, Las Venturas)',
                            'Complete character customization',
                            '120+ vehicles including planes and helicopters',
                            '72 main missions + hundreds of side jobs',
                            'Multiple endings based on choices'
                        ],
                        dlc: [
                            { id: 'sa-mission-pack', name: 'The Truth and You Can Trust Dogs Mission Pack' },
                            { id: 'sa-survival', name: 'Survival of the Fittest Pack' }
                        ]
                    };
                    break;
                case 'vicecity':
                    gameData = {
                        id: 'vicecity',
                        name: 'GTA: Vice City',
                        description: 'Tom Vance rises to power in 1980s Miami-style Vice City...',
                        version: '1.5.0',
                        fileSize: '65MB',
                        rating: 4.9,
                        missions: 38,
                        characters: ['Tom Vance'],
                        vehicles: 75,
                        mapSize: '15km²',
                        features: [
                            'Miami Vice atmosphere',
                            'Iconic 80s soundtrack',
                            'Business management system',
                            'Multiple endings'
                        ],
                        dlc: []
                    };
                    break;
                case 'gta3':
                    gameData = {
                        id: 'gta3',
                        name: 'GTA III: Liberty City Stories',
                        description: 'Claude\'s journey through the criminal underworld of Liberty City...',
                        version: '1.0.0',
                        fileSize: '45MB',
                        rating: 4.8,
                        missions: 36,
                        characters: ['Claude'],
                        vehicles: 60,
                        mapSize: '12km²',
                        features: [
                            'The game that started it all',
                            'Open world exploration',
                            'Multiple mission paths',
                            'Classic 90s soundtrack'
                        ],
                        dlc: []
                    };
                    break;
                case 'gtav':
                    gameData = {
                        id: 'gtav',
                        name: 'GTAIV: Liberté City',
                        description: 'Niko Bellic seeks the American Dream in modern Liberty City...',
                        version: '3.0.0',
                        fileSize: '150MB',
                        rating: 4.9,
                        missions: 60,
                        characters: ['Niko Bellic'],
                        vehicles: 200,
                        mapSize: '45km²',
                        features: [
                            'Modern open world gameplay',
                            'Advanced physics engine',
                            'Voice acting for all missions',
                            'Multiple DLCs included'
                        ],
                        dlc: [
                            { id: 'gtav-lost-damned', name: 'The Lost and Damned' },
                            { id: 'gtav-ballad-gay-tony', name: 'The Ballad of Gay Tony' },
                            { id: 'gtav-lost-pack', name: 'The Lost Pack' }
                        ]
                    };
                    break;
            }
            
            if (gameData) {
                res.json({ game: gameData });
            } else {
                res.status(404).json({ error: 'Game not found' });
            }
        });
        
        // Save/Load endpoints
        this.app.post('/api/saves', express.json(), (req, res) => {
            const { slot, gameId, data } = req.body;
            
            const saveData = {
                slot: slot,
                gameId: gameId,
                timestamp: Date.now(),
                data: data
            };
            
            this.state.saveSystem[`${gameId}_${slot}`] = saveData;
            
            res.json({ success: true, message: 'Game saved successfully' });
        });
        
        this.app.get('/api/saves/:slot', (req, res) => {
            const slot = req.params.slot;
            const saves = Object.values(this.state.saveSystem).filter(
                save => save.slot === parseInt(slot)
            );
            
            res.json({ saves: saves });
        });
        
        this.app.delete('/api/saves/:slot', (req, res) => {
            delete this.state.saveSystem[req.params.slot];
            res.json({ success: true });
        });
        
        // Serve main game index
        this.app.get('/', (req, res) => {
            res.sendFile(path.join(__dirname, '../browser-games/gta-collection/game-selector.html'));
        });
    }
    
    start(port = 3000) {
        const server = http.createServer
