// bergerLogic.js - Generovanie zápasov a výpočet priebežnej tabuľky

// Generuje kolá pomocou Circle (Polygon) metódy, čo je defacto Berger
function generateMatches(players) {
    const n = players.length;
    const odd = n % 2 !== 0;
    const numPlayers = odd ? n + 1 : n;
    
    // pole indexov, -1 reprezentuje fiktívneho hráča (BYE)
    let indices = Array.from({length: numPlayers}, (_, i) => i < n ? i : -1);
    
    const rounds = [];
    const numRounds = numPlayers - 1;
    const half = numPlayers / 2;
    
    // Pre unikátne ID
    const generateId = () => Math.random().toString(36).substr(2, 9);
    
    for (let round = 0; round < numRounds; round++) {
        for (let i = 0; i < half; i++) {
            const p1 = indices[i];
            const p2 = indices[numPlayers - 1 - i];
            
            // Ak ani jeden nie je fiktívny hráč, vytvor zápas
            if (p1 !== -1 && p2 !== -1) {
                let homeP = players[p1];
                let awayP = players[p2];
                
                // Rotácia domáci/hostia pre rovnováhu
                if (i === 0 && round % 2 !== 0) {
                    homeP = players[p2];
                    awayP = players[p1];
                }
                
                    rounds.push({
                        id: generateId(),
                        matchNumber: 0, // doplní sa neskôr
                        tableNumber: null,
                        round: round + 1,
                        homeId: homeP.id,
                        awayId: awayP.id,
                        homeName: `${(homeP.firstname||'').charAt(0).toUpperCase() + (homeP.firstname||'').slice(1).toLowerCase()} ${(homeP.lastname||'').charAt(0).toUpperCase() + (homeP.lastname||'').slice(1).toLowerCase()}`,
                        awayName: `${(awayP.firstname||'').charAt(0).toUpperCase() + (awayP.firstname||'').slice(1).toLowerCase()} ${(awayP.lastname||'').charAt(0).toUpperCase() + (awayP.lastname||'').slice(1).toLowerCase()}`,
                        sets: [], // list of { home: int, away: int, shorthand: string }
                        homeSets: 0,
                        awaySets: 0,
                        walkover: null, // null | 'home' | 'away'
                        winnerId: null, // null | id of winner
                        finished: false
                    });
            }
        }
        // Rotate: prvý zostáva, ostatní sa točia
        indices.splice(1, 0, indices.pop());
    }
    
    // Podľa štandardov Berger, zoradíme zápasy primárne podľa kôl a priradzujeme súvislé číslo
    let sortedRounds = rounds.sort((a, b) => a.round - b.round);
    sortedRounds.forEach((m, index) => { m.matchNumber = index + 1; });
    return sortedRounds;
}

// Výpočet tabuľky (ITTF Rules)
function calculateStandings(players, matches) {
    // 1. Inicializácia statsov pre každého hráča
    let stats = {};
    players.forEach(p => {
        stats[p.id] = {
            id: p.id,
            name: `${p.firstname} ${p.lastname}`,
            rank: p.rank,
            matchesPlayed: 0,
            wins: 0,
            losses: 0,
            points: 0,       // 2 win, 1 loss, 0 walkover loss
            setsWon: 0,
            setsLost: 0,
            ballsWon: 0,
            ballsLost: 0
        };
    });
    
    // 2. Vyhodnotenie zápasov
    matches.forEach(m => {
        if (!m.finished) return;
        
        let sHome = stats[m.homeId];
        let sAway = stats[m.awayId];
        
        sHome.matchesPlayed++;
        sAway.matchesPlayed++;
        
        sHome.setsWon += m.homeSets;
        sHome.setsLost += m.awaySets;
        sAway.setsWon += m.awaySets;
        sAway.setsLost += m.homeSets;
        
        // Rátať loptičky (ak sú zadané)
        m.sets.forEach(set => {
            sHome.ballsWon += set.home;
            sHome.ballsLost += set.away;
            sAway.ballsWon += set.away;
            sAway.ballsLost += set.home;
        });

        // Výhry, Prehry a Body (ITTF)
        if (m.walkover) {
            if (m.walkover === 'home') {
                sHome.wins++; sHome.points += 2;
                sAway.losses++; // sAway.points += 0 (kontumácia)
            } else {
                sAway.wins++; sAway.points += 2;
                sHome.losses++; // sHome.points += 0
            }
        } else {
            if (m.winnerId === m.homeId) {
                sHome.wins++; sHome.points += 2;
                sAway.losses++; sAway.points += 1; // 1 bod za odohranú prehru
            } else {
                sAway.wins++; sAway.points += 2;
                sHome.losses++; sHome.points += 1;
            }
        }
    });

    // 3. Počiatočné triedenie
    let table = Object.values(stats);
    table.sort((a, b) => b.points - a.points);
    
    // 4. Riešenie zhody
    // Zhlukujeme rovnaké body
    let pointer = 0;
    while(pointer < table.length) {
        let samePoints = [table[pointer]];
        let next = pointer + 1;
        while(next < table.length && table[next].points === table[pointer].points) {
            samePoints.push(table[next]);
            next++;
        }

        if (samePoints.length > 1) {
            // Minitabulka - vyfiltrujeme zapasy iba medzi previnilcami
            let tiedIds = samePoints.map(p => p.id);
            let miniMatches = matches.filter(m => m.finished && tiedIds.includes(m.homeId) && tiedIds.includes(m.awayId));
            
            // Rekurzívne zavoláme calculateStandings len pre týchto hráčov
            // Ale tu môže nastať nekonečný cyklus, takže urobíme len jednoúrovňovú minitabuľku
            
            let miniStats = {};
            tiedIds.forEach(id => {
                miniStats[id] = { points: 0, setsWon: 0, setsLost: 0, ballsWon: 0, ballsLost: 0 };
            });

            miniMatches.forEach(m => {
                let mh = miniStats[m.homeId];
                let ma = miniStats[m.awayId];
                mh.setsWon += m.homeSets; mh.setsLost += m.awaySets;
                ma.setsWon += m.awaySets; ma.setsLost += m.homeSets;
                
                m.sets.forEach(set => {
                    mh.ballsWon += set.home; mh.ballsLost += set.away;
                    ma.ballsWon += set.away; ma.ballsLost += set.home;
                });
                
                if(m.walkover === 'home') { mh.points+=2; }
                else if(m.walkover === 'away') { ma.points+=2; }
                else if(m.winnerId === m.homeId) { mh.points+=2; ma.points+=1;}
                else { ma.points+=2; mh.points+=1; }
            });

            samePoints.sort((a, b) => {
                let sA = miniStats[a.id];
                let sB = miniStats[b.id];
                
                // 1. Body zo vzájomných zápasov
                if (sB.points !== sA.points) return sB.points - sA.points;
                
                // 2. Pomer setov zo vzájomných zápasov (setsWon / setsLost)
                let ratioA = sA.setsLost === 0 ? sA.setsWon : sA.setsWon / sA.setsLost;
                let ratioB = sB.setsLost === 0 ? sB.setsWon : sB.setsWon / sB.setsLost;
                if (ratioB !== ratioA) return ratioB - ratioA;
                
                // 3. Pomer lôpt zo vzájomných zápasov
                let bRatioA = sA.ballsLost === 0 ? sA.ballsWon : sA.ballsWon / sA.ballsLost;
                let bRatioB = sB.ballsLost === 0 ? sB.ballsWon : sB.ballsWon / sB.ballsLost;
                if (bRatioB !== bRatioA) return bRatioB - bRatioA;

                // 4. Celkový pomer setov na turnaji
                let cRatioA = a.setsLost === 0 ? a.setsWon : a.setsWon / a.setsLost;
                let cRatioB = b.setsLost === 0 ? b.setsWon : b.setsWon / b.setsLost;
                if (cRatioB !== cRatioA) return cRatioB - cRatioA;
                
                // 5. Celkový rebríček pred turnajom (ako posledná inštancia)
                return a.rank - b.rank; 
            });

            // Vložíme naspäť do tabuľky
            for(let i=0; i<samePoints.length; i++){
                table[pointer+i] = samePoints[i];
            }
        }
        pointer = next;
    }

    return table;
}
