/**
 * GTA: Vice City Stories - Empire Building System
 * Complete territory control and business management
 */

class VCSEmpireSystem {
    constructor() {
        this.properties = [
            { id: '1', name: 'Trailer Park', type: 'residential', price: 5000, income: 100 },
            { id: '2', name: 'Viceport Warehouse', type: 'commercial', price: 10000, income: 250 },
            { id: '3', name: 'Starfish Island Mansion', type: 'luxury', price: 50000, income: 1500 },
            { id: '4', name: 'Downtown Storefront', type: 'commercial', price: 25000, income: 600 },
            { id: '5', name: 'Beach Resort', type: 'tourism', price: 75000, income: 2000 }
        ];
        
        this.gangs = [
            { id: 'trailer_park_mafia', name: 'Trailer Park Mafia', leader: 'Marty Jay Williams' },
            { id: 'cuban_gang', name: 'Cuban Gang', leader: 'Roberto Diaz' },
            { id: 'haitian_gang', name: 'Haitian Gang', leader: 'Frank Tenpenny' }
        ];
        
        this.territories = [
            { id: '1', name: 'Viceport', gang: 'trailer_park_mafia', owned: false },
            { id: '2', name: 'Downtown', gang: 'cuban_gang', owned: false },
            { id: '3', name: 'Starfish Island', gang: 'haitian_gang', owned: false }
        ];
        
        this.miniGames = {
            golf: {
                name: 'Golf Mini-game',
                type: 'mini-game',
                location: 'Oceanview Golf Club',
                difficulty: 'easy',
                holes: 18,
                score: 0
            },
            car_wash: {
                name: 'Car Wash',
                type: 'business',
                location: 'Viceport',
                difficulty: 'medium',
                progress: 0
            },
            taxi: {
                name: 'Taxi Service',
                type: 'business',
                location: 'Downtown',
                difficulty: 'medium',
                progress: 0
            },
            pizza_delivery: {
                name: 'Pizza Delivery',
                type: 'business',
                location: 'Vice City',
                difficulty: 'easy',
                progress: 0
            }
        };
    }
    
    getEmpireData() {
        return {
            properties: this.properties,
            income: this.calculateIncome(),
            territories: this.territories,
            reputation: 50
        };
    }
    
    calculateIncome() {
        return this.properties.reduce((total, prop) => total + prop.income, 0);
    }
    
    buyProperty(propertyId, money) {
        const property = this.properties.find(p => p.id === propertyId);
        if (property && money >= property.price) {
            return {
                success: true,
                property: property,
                remainingMoney: money - property.price
            };
        }
        return { success: false, message: 'Not enough money' };
    }
    
    takeOverTerritory(gangId) {
        const gang = this.gangs.find(g => g.id === gangId);
        if (gang) {
            return {
                success: true,
                gang: gang,
                message: `${gang.name} territory taken over!`
            };
        }
        return { success: false, message: 'Gang not found' };
    }
    
    playMiniGame(gameId) {
        const game = this.miniGames[gameId];
        if (game) {
            return {
                game: game,
                status: 'ready'
            };
        }
        return { success: false, message: 'Game not found' };
    }
}

export { VCSEmpireSystem };
