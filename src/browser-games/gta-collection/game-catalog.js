/**
 * GTA Collection - Game Catalog System v2.0
 * Complete game management and selection interface
 */

class GTACatalog {
    constructor() {
        this.games = [
            {
                id: 'gta3',
                title: 'GTA III: Liberty City Stories',
                subtitle: 'The game that started it all',
                year: 2001,
                rating: 4.8,
                coverImage: 'assets/gta3-cover.jpg',
                description: 'Claude\'s journey through the criminal underworld of Liberty City.',
                features: [
                    'Open world city exploration',
                    'Multiple mission paths',
                    '60+ vehicles to drive',
                    'Classic 90s soundtrack'
                ],
                size: '45MB',
                playable: true,
                screenshots: ['gta3-1.jpg', 'gta3-2.jpg', 'gta3-3.jpg']
            },
            
            {
                id: 'vicecity',
                title: 'GTA: Vice City',
                subtitle: 'It\'s all part of the Vice City story',
                year: 2002,
                rating: 4.9,
                coverImage: 'assets/vicecity-cover.jpg',
                description: 'Tom Vance rises to power in 1980s Miami-style Vice City.',
                features: [
                    'Miami Vice atmosphere',
                    '80s soundtrack',
                    'Business management',
                    'Multiple endings'
                ],
                size: '65MB',
                playable: true,
                screenshots: ['vc-1.jpg', 'vc-2.jpg', 'vc-3.jpg']
            },
            
            {
                id: 'sa',
                title: 'GTA: San Andreas',
                subtitle: 'It\'s been a long trip back to the city, homie...',
                year: 2004,
                rating: 5.0,
                coverImage: 'assets/sa-cover.jpg',
                description: 'Carl Johnson returns home and must reclaim what was lost.',
                features: [
                    'Largest open world ever',
                    '3 cities to explore',
                    '120+ vehicles including planes & helicopters',
                    '72 main missions + hundreds of side jobs',
                    'Character customization'
                ],
                size: '120MB',
                playable: true,
                screenshots: ['sa-1.jpg', 'sa-2.jpg', 'sa-3.jpg'],
                dlc: [
                    { id: 'sa-mission-pack', name: 'The Truth and You Can Trust Dogs Mission Pack' },
                    { id: 'sa-survival', name: 'Survival of the Fittest Pack' }
                ]
            },
            
            {
                id: 'gtav',
                title: 'GTA IV: Liberté City',
                subtitle: 'This is Liberty. It\'s a big city full of people with dreams.',
                year: 2008,
                rating: 4.9,
                coverImage: 'assets/gtav-cover.jpg',
                description: 'Niko Bellic seeks the American Dream in modern Liberty City.',
                features: [
                    'Modern open world gameplay',
                    'Advanced physics engine',
                    '200+ vehicles including helicopters',
                    'Voice acting for all missions',
                    'Multiple DLCs included'
                ],
                size: '150MB',
                playable: true,
                screenshots: ['gtav-1.jpg', 'gtav-2.jpg', 'gtav-3.jpg'],
                dlc: [
                    { id: 'gtav-lost-damned', name: 'The Lost and Damned' },
                    { id: 'gtav-ballad-gay-tony', name: 'The Ballad of Gay Tony' },
                    { id: 'gtav-lost-pack', name: 'The Lost Pack' }
                ]
            }
        ];
    }
    
    getGameById(id) {
        return this.games.find(game => game.id === id);
    }
    
    searchGames(query) {
        const queryLower = query.toLowerCase();
        return this.games.filter(game => 
            game.title.toLowerCase().includes(queryLower) ||
            game.description.toLowerCase().includes(queryLower)
        );
    }
}

// Export catalog
export default GTACatalog;
