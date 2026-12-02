/**
 * GTA: Vice City Stories - Mission Data
 * Complete mission system with main and side missions
 */

class VCSMissionData {
    constructor() {
        this.mainMissions = [
            { id: 'intro', name: 'The Beginning', area: 'Viceport', difficulty: 'easy' },
            { id: 'first_journey', name: 'First Journey', area: 'Downtown', difficulty: 'easy' },
            { id: 'the_meeting', name: 'The Meeting', area: 'Viceport', difficulty: 'medium' },
            { id: 'the_threat', name: 'The Threat', area: 'Downtown', difficulty: 'medium' },
            { id: 'the_love_of_money', name: 'The Love of Money', area: 'Starfish Island', difficulty: 'medium' },
            { id: 'the_resistance', name: 'The Resistance', area: 'Viceport', difficulty: 'hard' },
            { id: 'the_dance', name: 'The Dance', area: 'Downtown', difficulty: 'hard' },
            { id: 'the_reunion', name: 'The Reunion', area: 'Starfish Island', difficulty: 'hard' },
            { id: 'the_belongings', name: 'The Belongings', area: 'Viceport', difficulty: 'hard' },
            { id: 'the_end', name: 'The End', area: 'Downtown', difficulty: 'expert' }
        ];
        
        this.sideMissions = [
            { id: 'golf', name: 'Golf Mini-game', type: 'mini-game', location: 'Oceanview Golf Club' },
            { id: 'car_wash', name: 'Car Wash', type: 'business', location: 'Viceport' },
            { id: 'taxi', name: 'Taxi Service', type: 'business', location: 'Downtown' },
            { id: 'pizza_delivery', name: 'Pizza Delivery', type: 'business', location: 'Vice City' },
            { id: 'empire_building', name: 'Empire Building', type: 'territory', location: 'Multiple' }
        ];
        
        this.empireProperties = [
            { id: '1', name: 'Trailer Park', type: 'residential', price: 5000, income: 100 },
            { id: '2', name: 'Viceport Warehouse', type: 'commercial', price: 10000, income: 250 },
            { id: '3', name: 'Starfish Island Mansion', type: 'luxury', price: 50000, income: 1500 },
            { id: '4', name: 'Downtown Storefront', type: 'commercial', price: 25000, income: 600 },
            { id: '5', name: 'Beach Resort', type: 'tourism', price: 75000, income: 2000 }
        ];
        
        this.vehicleFleet = [
            { id: 'cavalcade', name: 'Cavalcade', speed: 75, type: 'sedan' },
            { id: 'intruder', name: 'Intruder', speed: 90, type: 'sport' },
            { id: 'patriot', name: 'Patriot', speed: 60, type: 'suv' },
            { id: 'sabre', name: 'Sabre', speed: 85, type: 'convertible' },
            { id: 'tanker', name: 'Tanker', speed: 45, type: 'truck' },
            { id: 'coach', name: 'Coach', speed: 55, type: 'bus' }
        ];
        
        this.weaponArsenal = [
            { id: 'fists', name: 'Fists', damage: 10, type: 'melee' },
            { id: 'pistol', name: '9mm Pistol', damage: 25, type: 'firearm' },
            { id: 'shotgun', name: 'Shotgun', damage: 40, type: 'firearm' },
            { id: 'smg', name: 'UZI', damage: 30, type: 'firearm' },
            { id: 'rifle', name: 'M16', damage: 50, type: 'firearm' },
            { id: 'grenade', name: 'Grenade', damage: 60, type: 'explosive' }
        ];
    }
    
    getMainMissions() {
        return this.mainMissions;
    }
    
    getSideMissions() {
        return this.sideMissions;
    }
    
    getEmpireProperties() {
        return this.empireProperties;
    }
    
    getVehicleFleet() {
        return this.vehicleFleet;
    }
    
    getWeaponArsenal() {
        return this.weaponArsenal;
    }
}

export { VCSMissionData };
