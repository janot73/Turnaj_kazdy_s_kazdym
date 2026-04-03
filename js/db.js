const db = new Dexie('TableTennisTournamentDB');

db.version(1).stores({
    players: '++id, firstname, lastname, club, year, rank',
    tournaments: '++id, name, date, status'
    // Turnaj objekt bude mať property 'matches' s poľom objektov a 'standings' a 'players' (zoznam zúčastnených s menami)
});

const PlayerDB = {
    getAll: () => db.players.toArray(),
    add: (player) => db.players.add(player),
    update: (id, player) => db.players.update(id, player),
    delete: (id) => db.players.delete(id)
};

const TournamentDB = {
    getAll: () => db.tournaments.reverse().toArray(), // najnovšie prvé
    getActive: () => db.tournaments.where('status').equals('active').first(),
    getArchived: () => db.tournaments.where('status').equals('archived').reverse().toArray(),
    add: (tournament) => db.tournaments.add(tournament),
    update: (id, data) => db.tournaments.update(id, data),
    delete: (id) => db.tournaments.delete(id)
};
