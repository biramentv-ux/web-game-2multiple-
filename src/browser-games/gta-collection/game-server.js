/**
 * GTA Collection - WebSocket Server v2.0
 * Handles game sessions, saves, and multiplayer functionality
 */

const { WebSocketServer } = require('ws');

class GTAGameServer {
    constructor(port = 3001) {
        this.port = port;
        this.clients = new Map();
        this.sessions = new Map();
        this.saves = {};
        
        // Initialize WebSocket server
        this.wss = new WebSocketServer({ port: this.port });
        
        this.setupHandlers();
    }
    
    setupHandlers() {
        this.wss.on('connection', (ws) => {
            const clientId = `client_${Date.now()}`;
            
            ws.id = clientId;
            ws.gameId = null;
            ws.session = null;
            
            this.clients.set(clientId, ws);
            
            // Send welcome message
            ws.send(JSON.stringify({
                type: 'welcome',
                clientId: clientId,
                message: 'Connected to GTA Game Server'
            }));
            
            // Handle incoming messages
            ws.on('message', (data) => {
                try {
                    const message = JSON.parse(data);
                    this.handleMessage(ws, message);
                } catch (err) {
                    console.error('Message error:', err);
                }
            });
            
            // Handle disconnect
            ws.on('close', () => {
                this.clients.delete(clientId);
                console.log(`Client disconnected: ${clientId}`);
            });
        });
    }
    
    handleMessage(ws, message) {
        const { type, data } = message;
        
        switch (type) {
            case 'load_game':
                this.loadGame(ws, data.gameId);
                break;
                
            case 'save_game':
                this.saveGame(ws, data.slot, data.state);
                break;
                
            case 'load_save':
                this.loadSave(ws, data.slot);
                break;
                
            case 'get_saves':
                this.getSaves(ws);
                break;
                
            case 'delete_save':
                this.deleteSave(ws, data.slot);
                break;
                
            case 'game_update':
                this.handleGameUpdate(ws, data);
                break;
        }
    }
    
    loadGame(ws, gameId) {
        ws.gameId = gameId;
        
        // Initialize session
        const session = {
            id: `session_${Date.now()}`,
            gameId: gameId,
            startTime: Date.now(),
            players: []
        };
        
        this.sessions.set(session.id, session);
        ws.session = session;
        
        ws.send(JSON.stringify({
            type: 'game_loaded',
            sessionId: session.id,
            gameId: gameId
        }));
    }
    
    saveGame(ws, slot, gameState) {
        const key = `${ws.id}_${slot}`;
        this.saves[key] = {
            slot: slot,
            client: ws.id,
            timestamp: Date.now(),
            data: gameState
        };
        
        ws.send(JSON.stringify({
            type: 'save_success',
            slot: slot,
            message: 'Game saved successfully'
        }));
    }
    
    loadSave(ws, slot) {
        const key = `${ws.id}_${slot}`;
        const saveData = this.saves[key];
        
        if (saveData) {
            ws.send(JSON.stringify({
                type: 'save_loaded',
                data: saveData.data
            }));
        } else {
            ws.send(JSON.stringify({
                type: 'save_error',
                message: 'Save file not found'
            }));
        }
    }
    
    getSaves(ws) {
        const saves = Object.entries(this.saves)
            .filter(([key]) => key.startsWith(`${ws.id}_`))
            .map(([key, data]) => ({ slot: data.slot, timestamp: data.timestamp }));
        
        ws.send(JSON.stringify({
            type: 'saves_list',
            saves: saves
        }));
    }
    
    deleteSave(ws, slot) {
        const key = `${ws.id}_${slot}`;
        delete this.saves[key];
        
        ws.send(JSON.stringify({
            type: 'save_deleted',
            slot: slot
        }));
    }
    
    handleGameUpdate(ws, updateData) {
        // Process game state updates
        // Could broadcast to other players in multiplayer mode
    }
    
    start() {
        console.log(`GTA Game Server started on port ${this.port}`);
    }
}

module.exports = GTAGameServer;
