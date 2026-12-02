/**
 * Dyrak Racing Multiplayer - GTA Game Collection Platform v2.0
 * Multi-game browser platform supporting multiple GTA titles
 */

class GTAGamePlatform {
    constructor() {
        this.currentGame = null;
        this.games = {};
        this.gameRegistry = new Map();
        
        // Register all available games
        this.registerGames();
        
        // Platform state
        this.state = {
            initialized: false,
            canvas: null,
            context: null,
            audioContext: null,
            storage: null,
            currentGameId: null,
            gameInstances: new Map()
        };
    }
    
    registerGames() {
        // GTA 3 - Liberty City
        this.gameRegistry.set('gta3', {
            id: 'gta3',
            name: 'GTA III: Liberty City Stories',
            description: 'The game that started it all. Welcome to Liberty City.',
            year: 2001,
            version: '1.0.0',
            fileSize: '45MB',
            rating: 4.8,
            missions: 36,
            characters: ['Claude'],
            vehicles: 60,
            mapSize: '12km²',
            loadFn: () => import('./gta3/liberty-city.js').then(m => new m.GTALibertyCity()),
            icon: '🏙️'
        });
        
        // GTA Vice City
        this.gameRegistry.set('vicecity', {
            id: 'vicecity',
            name: 'GTA: Vice City',
            description: 'It\'s all part of the Vice City story.',
            year: 2002,
            version: '1.5.0',
            fileSize: '65MB',
            rating: 4.9,
            missions: 38,
            characters: ['Tom Vance'],
            vehicles: 75,
            mapSize: '15km²',
            loadFn: () => import('./vice-city/vicecity.js').then(m => new m.GTAViceCity()),
            icon: '🌴'
        });
        
        // GTA San Andreas
        this.gameRegistry.set('sa', {
            id: 'sa',
            name: 'GTA: San Andreas',
            description: 'It\'s been a long trip back to the city, homie...',
            year: 2004,
            version: '2.0.0',
            fileSize: '120MB',
            rating: 5.0,
            missions: 72,
            characters: ['Carl Johnson'],
            vehicles: 120,
            mapSize: '38km²',
            dlc: [
                { id: 'sa-mission-pack', name: 'The Truth and You Can Trust Dogs Mission Pack' },
                { id: 'sa-survival', name: 'Survival of the Fittest Pack' }
            ],
            loadFn: () => import('./san-andreas/sanandreas.js').then(m => new m.GTASanAndreas()),
            icon: '🐕'
        });
        
        // GTA 4 + DLCs
        this.gameRegistry.set('gtav', {
            id: 'gtav',
            name: 'GTA IV: Liberté City',
            description: 'This is Liberty. It\'s a big city full of people with dreams.',
            year: 2008,
            version: '3.0.0',
            fileSize: '150MB',
            rating: 4.9,
            missions: 60,
            characters: ['Niko Bellic'],
            vehicles: 200,
            mapSize: '45km²',
            dlc: [
                { id: 'gtav-lost-damned', name: 'The Lost and Damned' },
                { id: 'gtav-ballad-gay-tony', name: 'The Ballad of Gay Tony' },
                { id: 'gtav-lost-pack', name: 'The Lost Pack' }
            ],
            loadFn: () => import('./gtav/gta-v.js').then(m => new m.GTAVBrowserGame()),
            icon: '🗽'
        });
    }
    
    async initialize(canvasElement) {
        this.state.canvas = canvasElement;
        
        // Initialize WebGL context
        const glOptions = {
            antialias: true,
            alpha: false,
            depth: true,
            stencil: false
        };
        
        this.state.context = canvasElement.getContext('webgl', glOptions) || 
                            canvasElement.getContext('2d');
        
        // Initialize audio
        this.state.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        
        // Initialize storage
        this.state.storage = {
            save: (gameId, data) => {
                const key = `gta_save_${gameId}`;
                localStorage.setItem(key, JSON.stringify(data));
            },
            load: (gameId) => {
                const key = `gta_save_${gameId}`;
                return JSON.parse(localStorage.getItem(key) || '{}');
            }
        };
        
        this.state.initialized = true;
        console.log('GTA Platform initialized successfully');
    }
    
    async loadGame(gameId) {
        const gameInfo = this.gameRegistry.get(gameId);
        if (!gameInfo) {
            throw new Error(`Game not found: ${gameId}`);
        }
        
        // Check if already loaded
        if (this.state.gameInstances.has(gameId)) {
            return this.state.gameInstances.get(gameId);
        }
        
        console.log(`Loading game: ${gameInfo.name}`);
        
        // Load the game module
        const gameInstance = await gameInfo.loadFn();
        
        // Initialize with platform context
        gameInstance.initialize({
            canvas: this.state.canvas,
            context: this.state.context,
            audioContext: this.state.audioContext,
            storage: this.state.storage
        });
        
        // Store instance
        this.state.gameInstances.set(gameId, gameInstance);
        this.state.currentGameId = gameId;
        this.currentGame = gameInstance;
        
        return gameInstance;
    }
    
    getAvailableGames() {
        const games = [];
        for (const [id, info] of this.gameRegistry) {
            games.push({ id, ...info });
        }
        return games;
    }
    
    getGameInfo(gameId) {
        return this.gameRegistry.get(gameId);
    }
}

// Export platform
export default GTAGamePlatform;

// Create global instance
window.GTAPlatform = new GTAGamePlatform();
