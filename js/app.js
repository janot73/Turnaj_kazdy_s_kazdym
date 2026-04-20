// app.js

let activeTournament = null;
let currentSettings = { format: 5, targetWins: 3 }; // Target wins
let matchToScore = null; // Aktuálne otvorený zápas v modale
let tournamentSetupPlayers = [];
let selectedPlayerIds = new Set();

// Zisti aktivnu sezonu z datumu
function getCurrentSeason() {
    let now = new Date();
    let year = now.getFullYear();
    let month = now.getMonth() + 1; // 1-12
    return month >= 8 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
}
const currentSeason = getCurrentSeason();
document.addEventListener('DOMContentLoaded', () => {
    let sEl = document.getElementById('global-season');
    if(sEl) sEl.innerText = currentSeason;
});

// Formátovanie shorthand skóre, napr. "7" -> {h: 11, a: 7}, "-7" resp. "-07" -> {h: 7, a: 11}
// Podpora pre dlhšie sety napr "12" -> {h: 14, a: 12}, "-12" -> {h: 12, a: 14}
function parseScore(inputStr) {
    let str = inputStr.trim();
    if (!str) return null;
    
    // Klasický formát 11:7, 11-7, 11/7
    let matchPair = str.match(/^(\d+)[\:\-\/](\d+)$/);
    if (matchPair) {
        return { home: parseInt(matchPair[1]), away: parseInt(matchPair[2]) };
    }
    
    // Shorthand formát: 7, -7, 12, -12
    let val = parseInt(str);
    if (isNaN(val)) return null;

    let home, away;
    if (val >= 0) { // Domáci vyhral
        away = val;
        home = away < 10 ? 11 : away + 2; 
    } else { // Hostia vyhrali (záporné číslo)
        home = Math.abs(val);
        away = home < 10 ? 11 : home + 2;
    }
    return { home, away };
}

// == UI & Navigation ==
const views = {
    'nav-db': 'view-db',
    'nav-new': 'view-new',
    'nav-active': 'view-active',
    'nav-archive': 'view-archive'
};

function switchView(viewId) {
    Object.values(views).forEach(id => document.getElementById(id).classList.add('hidden'));
    document.getElementById(views[viewId]).classList.remove('hidden');
    
    Object.keys(views).forEach(id => document.getElementById(id).classList.remove('active'));
    document.getElementById(viewId).classList.add('active');

    if (viewId === 'nav-db') loadPlayersDB();
    if (viewId === 'nav-new') setupNewTournament();
    if (viewId === 'nav-active') loadActiveTournament();
    if (viewId === 'nav-archive') loadArchive();
}

Object.keys(views).forEach(id => {
    document.getElementById(id).addEventListener('click', (e) => {
        e.preventDefault();
        switchView(id);
    });
});

// == Database View ==
let dbPlayersCache = [];

async function loadPlayersDB() {
    dbPlayersCache = await PlayerDB.getAll();
    
    dbPlayersCache.forEach(p => {
        if(!p.ranks) p.ranks = {};
        if(p.rank && !p.ranks[currentSeason]) p.ranks[currentSeason] = p.rank;
        p.currentRank = p.ranks[currentSeason] || 99999;
    });
    
    // Zoradenie (1-1000 SVK, 1001-10000 kraj atd.), t.j. vzdy od najmensieho cisla
    dbPlayersCache.sort((a,b) => a.currentRank - b.currentRank);
    
    if(document.getElementById('db-search')) {
        document.getElementById('db-search').value = ''; // vymazať search po novom načítaní aby videli aspoň prvých 10
    }

    renderDBplayers();
}

window.renderDBplayers = function() {
    const tbody = document.getElementById('db-player-list');
    if(!tbody) return;
    tbody.innerHTML = '';
    
    let query = (document.getElementById('db-search')?.value || '').toLowerCase().trim();
    
    let filtered = dbPlayersCache;
    if (query !== '') {
        filtered = dbPlayersCache.filter(p => 
            (p.lastname || '').toLowerCase().includes(query) ||
            (p.firstname || '').toLowerCase().includes(query) ||
            (p.club || '').toLowerCase().includes(query) ||
            (p.regNumber || '').toLowerCase().includes(query)
        );
    }
    
    let toRender = filtered.slice(0, 10);
    
    if (toRender.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted" style="padding:2rem;">Žiadni hráči nevyhovujú kritériám vyhľadávania.</td></tr>`;
        return;
    }
    
    toRender.forEach(p => {
        let displayRank = p.currentRank === 99999 ? '-' : p.currentRank;
        let tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${displayRank}</strong></td>
            <td>${p.regNumber || '-'}</td>
            <td>${(p.firstname||'').charAt(0).toUpperCase() + (p.firstname||'').slice(1).toLowerCase()}</td>
            <td>${(p.lastname||'').charAt(0).toUpperCase() + (p.lastname||'').slice(1).toLowerCase()}</td>
            <td>${p.club || '-'}</td>
            <td>${p.year || '-'}</td>
            <td>
                <button class="btn btn-secondary btn-sm" onclick="editPlayer(${p.id})"><i class="fa-solid fa-pen"></i></button>
                <button class="btn btn-danger btn-sm" onclick="deletePlayer(${p.id})"><i class="fa-solid fa-trash"></i></button>
            </td>
        `;
        tbody.appendChild(tr);
    });
    
    if (filtered.length > 10) {
        let tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="7" class="text-center text-muted" style="padding:1rem;">... a ďalších ${filtered.length - 10} hráčov skrytých. (Zadajte presnejšie meno do vyhľadávacieho políčka)</td>`;
        tbody.appendChild(tr);
    }
}

document.getElementById('btn-add-player').addEventListener('click', async () => {
    document.getElementById('form-player').reset();
    document.getElementById('p-id').value = '';
    document.getElementById('modal-player-title').innerText = 'Pridať hráča';
    
    // Výpočet pre "Neregistrovaný" rebríček (11000+) pre aktuálnu sezónu
    let players = await PlayerDB.getAll();
    let maxFreeRank = 10999;
    players.forEach(p => {
        let r = p.ranks ? (p.ranks[currentSeason] || 0) : (p.rank || 0);
        if (r >= 11000 && r < 99999 && r > maxFreeRank) {
            maxFreeRank = Math.floor(r);
        }
    });
    document.getElementById('p-rank').value = maxFreeRank + 1;

    document.getElementById('modal-player').classList.remove('hidden');
});

document.getElementById('btn-swap-all-names')?.addEventListener('click', async () => {
    if(!confirm('POZOR: Naozaj chcete hromadne prehodiť OPAČNE krstné meno a priezvisko úplne všetkým hráčom vo Vašej databáze naraz?')) return;
    
    let players = await PlayerDB.getAll();
    if(players.length === 0) return;
    
    for(let p of players) {
        let temp = p.firstname;
        p.firstname = p.lastname;
        p.lastname = temp;
        await PlayerDB.update(p.id, { firstname: p.firstname, lastname: p.lastname });
    }
    
    loadPlayersDB();
    alert(`Úspešne prehodené u vštkých ${players.length} hráčov.`);
});

document.querySelectorAll('.close-modal').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.target.closest('.modal').classList.add('hidden');
    });
});

document.getElementById('form-player').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('p-id').value;
    const inputRank = document.getElementById('p-rank').value;
    let rankVal = inputRank ? parseFloat(inputRank) : 99999;

    let ranks = {};
    if (id) {
        let oldP = await db.players.get(parseInt(id));
        ranks = oldP.ranks || {};
    }
    ranks[currentSeason] = rankVal;

    const player = {
        firstname: document.getElementById('p-firstname').value,
        lastname: document.getElementById('p-lastname').value,
        regNumber: document.getElementById('p-regnumber').value,
        club: document.getElementById('p-club').value,
        year: document.getElementById('p-year').value ? parseInt(document.getElementById('p-year').value) : null,
        rank: rankVal,
        ranks: ranks
    };

    if (id) {
        await PlayerDB.update(parseInt(id), player);
    } else {
        await PlayerDB.add(player);
    }
    
    document.getElementById('modal-player').classList.add('hidden');
    loadPlayersDB();
});

window.editPlayer = async (id) => {
    const player = await db.players.get(id);
    if (!player) return;
    document.getElementById('p-id').value = player.id;
    document.getElementById('p-firstname').value = player.firstname;
    document.getElementById('p-lastname').value = player.lastname;
    document.getElementById('p-regnumber').value = player.regNumber || '';
    document.getElementById('p-club').value = player.club || '';
    document.getElementById('p-year').value = player.year || '';
    document.getElementById('p-rank').value = player.ranks ? (player.ranks[currentSeason] || '') : (player.rank || '');
    document.getElementById('modal-player-title').innerText = 'Upraviť hráča';
    document.getElementById('modal-player').classList.remove('hidden');
};

window.swapNames = function() {
    let fnEl = document.getElementById('p-firstname');
    let lnEl = document.getElementById('p-lastname');
    if (!fnEl || !lnEl) return;
    let temp = fnEl.value;
    fnEl.value = lnEl.value;
    lnEl.value = temp;
};

window.deletePlayer = async (id) => {
    if (confirm('Naozaj chcete zmazať tohto hráča?')) {
        await PlayerDB.delete(id);
        loadPlayersDB();
    }
};

// == New Tournament Setup ==
async function setupNewTournament() {
    const act = await TournamentDB.getActive();
    if (act) {
        document.getElementById('view-new').innerHTML = '<div class="alert alert-warning">Ukončite prebiehajúci turnaj pred vytvorením nového!</div>';
        return;
    }

    let players = await PlayerDB.getAll();
    players.forEach(p => {
        p.currentRank = p.ranks ? (p.ranks[currentSeason] || p.rank || 99999) : (p.rank || 99999);
    });
    tournamentSetupPlayers = players;
    selectedPlayerIds.clear();
    
    if (document.getElementById('player-search')) {
        document.getElementById('player-search').value = '';
        document.getElementById('search-results').classList.add('hidden');
    }

    // Generátory názvu default
    if(document.getElementById('t-name')) {
        document.getElementById('t-name').value = `Turnaj ${new Date().toLocaleDateString('sk-SK')}`;
    }
    updateSelectedPlayersUI();
}

// Search Window Logic
document.getElementById('player-search')?.addEventListener('input', (e) => {
    let q = e.target.value.toLowerCase().trim();
    let resDiv = document.getElementById('search-results');
    resDiv.innerHTML = '';
    
    if (q.length < 1) {
        resDiv.classList.add('hidden');
        return;
    }
    
    let matches = tournamentSetupPlayers.filter(p => 
        !selectedPlayerIds.has(p.id) &&
        (p.firstname.toLowerCase().includes(q) || p.lastname.toLowerCase().includes(q))
    ).slice(0, 10);
    
    if (matches.length === 0) {
        resDiv.innerHTML = '<div style="padding:1rem; color:#888;">Žiadni hráči nenaistí.</div>';
    } else {
        matches.forEach(p => {
            let div = document.createElement('div');
            div.className = 'search-item';
            let rn = p.currentRank === 99999 ? '-' : p.currentRank;
            div.innerHTML = `<strong>${p.lastname} ${p.firstname}</strong> <span class="text-muted">(Rank: ${rn})</span>`;
            div.addEventListener('click', () => {
                selectedPlayerIds.add(p.id);
                e.target.value = '';
                resDiv.classList.add('hidden');
                updateSelectedPlayersUI();
            });
            resDiv.appendChild(div);
        });
    }
    resDiv.classList.remove('hidden');
});

// Zavorit search dropdown
document.addEventListener('click', (e) => {
    if (!e.target.closest('#player-search') && !e.target.closest('#search-results')) {
        document.getElementById('search-results')?.classList.add('hidden');
    }
});

function updateSelectedPlayersUI() {
    const list = document.getElementById('new-t-player-list');
    if (!list) return;
    list.innerHTML = '';
    
    let selected = tournamentSetupPlayers.filter(p => selectedPlayerIds.has(p.id));
    
    // Zobrazenie podľa priezviska
    selected.sort((a,b) => (a.lastname || '').localeCompare(b.lastname || '', 'sk'));
    
    selected.forEach((p, index) => {
        let displayRank = p.currentRank === 99999 ? '-' : p.currentRank;
        let div = document.createElement('div');
        div.className = 'player-select-item';
        div.innerHTML = `
            <div style="flex-grow:1; display:flex; justify-content:space-between; align-items:center;">
                <span>
                    <strong style="color:var(--orange-primary); margin-right:8px;">${index + 1}.</strong> 
                    <strong>${(p.firstname||'').charAt(0).toUpperCase() + (p.firstname||'').slice(1).toLowerCase()} ${(p.lastname||'').charAt(0).toUpperCase() + (p.lastname||'').slice(1).toLowerCase()}</strong> 
                    <span class="text-muted" style="margin-left: 5px;">(${p.club || ''})</span>
                </span>
                <span class="badge badge-silver" style="margin-right:1rem;">R: ${displayRank}</span>
            </div>
        `;
        let rmBtn = document.createElement('button');
        rmBtn.className = 'remove-player-btn';
        rmBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
        rmBtn.title = 'Odstrániť z registrácie';
        rmBtn.addEventListener('click', () => {
            selectedPlayerIds.delete(p.id);
            updateSelectedPlayersUI();
        });
        div.appendChild(rmBtn);
        list.appendChild(div);
    });
    
    document.getElementById('selected-count').innerText = selectedPlayerIds.size;
    const btn = document.getElementById('btn-start-tournament');
    if (selectedPlayerIds.size >= 3 && selectedPlayerIds.size <= 16) {
        btn.disabled = false;
    } else {
        btn.disabled = true;
    }
}

document.getElementById('form-new-tournament')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
        const selectedIds = Array.from(selectedPlayerIds);
        
        let allPlayers = await PlayerDB.getAll();
        let tournamentPlayers = allPlayers.filter(p => selectedIds.includes(p.id)).map(p => {
            let tP = {...p};
            tP.rank = p.ranks ? (p.ranks[currentSeason] || p.rank || 99999) : (p.rank || 99999);
            return tP;
        });
        
        // Zoradiť podľa aktuálnej sezóny od najlepšieho (1) po najhoršieho (11000+)
        tournamentPlayers.sort((a,b) => a.rank - b.rank);
        
        let matches = generateMatches(tournamentPlayers);
        if(!matches || matches.length === 0) {
            alert('Chyba: Zoznam zápasov sa nevygeneroval (príliš málo hráčov alebo neznáma chyba).');
            return;
        }
        
        const maxSets = parseInt(document.getElementById('t-format').value);

        const tournament = {
            name: document.getElementById('t-name').value,
            date: new Date().toISOString(),
            status: 'active',
            format: maxSets, 
            targetWins: Math.ceil(maxSets / 2),
            players: tournamentPlayers,
            matches: matches
        };

        await TournamentDB.add(tournament);
        switchView('nav-active');
    } catch (err) {
        alert('Vyskytla sa chyba pri generovaní turnaja: ' + err.message);
        console.error(err);
    }
});

document.getElementById('btn-delete-tournament')?.addEventListener('click', async () => {
    if(!activeTournament) return;
    if(confirm('Kritická operácia: Naozaj chcete celkom zmazať voľajaký rozlosovaný turnaj? Všetky vpísané výsledky zmiznú a tento turnaj NEBUDE zachovaný ani v archíve!')) {
        await TournamentDB.delete(activeTournament.id);
        activeTournament = null;
        loadActiveTournament();
    }
});

// == Active Tournament ==

// Tabs logic
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        
        let tabId = e.target.dataset.tab;
        
        document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));
        document.getElementById('tab-' + tabId).classList.remove('hidden');
        
        let fNav = document.getElementById('global-matches-nav');
        if (fNav) {
            if (tabId === 'matches') fNav.classList.remove('hidden');
            else fNav.classList.add('hidden');
        }
    });
});

async function loadActiveTournament() {
    activeTournament = await TournamentDB.getActive();
    
    if (!activeTournament) {
        if(document.getElementById('active-no-tournament-msg')) {
            document.getElementById('active-no-tournament-msg').classList.remove('hidden');
            document.getElementById('active-tournament-content').classList.add('hidden');
        }
        return; 
    }
    
    if(document.getElementById('active-no-tournament-msg')) {
        document.getElementById('active-no-tournament-msg').classList.add('hidden');
        document.getElementById('active-tournament-content').classList.remove('hidden');
    }

    // Refresh UI properly if it was restored
    if(document.getElementById('active-title')) {
        document.getElementById('active-title').innerText = activeTournament.name;
    }

    // Spätná kompatibilita: ak staršie zápasy vygenerované pred updatom nemajú 'matchNumber', dogenerujme ich.
    let patched = false;
    activeTournament.matches.forEach((m, idx) => {
        if (!m.matchNumber) {
            m.matchNumber = idx + 1;
            patched = true;
        }
    });
    
    // Auto-sync mien s hlavnou databázou (ak napr. používateľ hromadne prehodil mená)
    let syncPatched = false;
    let allDB = await PlayerDB.getAll();
    activeTournament.players.forEach(ap => {
        let dbP = allDB.find(p => p.id === ap.id);
        if (dbP) {
            if (ap.firstname !== dbP.firstname || ap.lastname !== dbP.lastname) {
                ap.firstname = dbP.firstname;
                ap.lastname = dbP.lastname;
                syncPatched = true;
            }
        }
    });

    if (patched || syncPatched) {
        if (syncPatched) { // Propagate fixes to matches
            activeTournament.matches.forEach(m => {
                let hp = activeTournament.players.find(x => x.id === m.homeId);
                let aP = activeTournament.players.find(x => x.id === m.awayId);
                if (hp) m.homeName = `${(hp.firstname||'').charAt(0).toUpperCase()+(hp.firstname||'').slice(1).toLowerCase()} ${(hp.lastname||'').charAt(0).toUpperCase()+(hp.lastname||'').slice(1).toLowerCase()}`;
                if (aP) m.awayName = `${(aP.firstname||'').charAt(0).toUpperCase()+(aP.firstname||'').slice(1).toLowerCase()} ${(aP.lastname||'').charAt(0).toUpperCase()+(aP.lastname||'').slice(1).toLowerCase()}`;
            });
        }
        await TournamentDB.update(activeTournament.id, { players: activeTournament.players, matches: activeTournament.matches });
    }

    renderActivePlayersList();
    renderRoundsFilter();
    renderMatches();
    renderStandings();
    renderCrossTable();
}

function renderActivePlayersList() {
    const list = document.getElementById('active-players-list');
    if(!list) return;
    list.innerHTML = '';
    
    let sortMode = 'lastname';
    if(document.getElementById('active-players-sort')) {
        sortMode = document.getElementById('active-players-sort').value;
    }
    
    let players = [...activeTournament.players];
    if (sortMode === 'lastname') {
        players.sort((a,b) => (a.lastname || '').localeCompare(b.lastname || '', 'sk'));
    } else {
        players.sort((a,b) => (a.rank || 99999) - (b.rank || 99999));
    }
    
    players.forEach((p, idx) => {
        let displayRank = p.rank === 99999 ? '-' : p.rank;
        let tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${idx + 1}.</strong></td>
            <td>${(p.firstname||'').charAt(0).toUpperCase() + (p.firstname||'').slice(1).toLowerCase()} ${(p.lastname||'').charAt(0).toUpperCase() + (p.lastname||'').slice(1).toLowerCase()}</td>
            <td>${p.club || '-'}</td>
            <td>${displayRank}</td>
        `;
        list.appendChild(tr);
    });
}

function renderRoundsFilter() {
    const rounds = [...new Set(activeTournament.matches.map(m => m.round))];
    const select = document.getElementById('round-select');
    select.innerHTML = '<option value="all">Všetky kolá</option>';
    rounds.forEach(r => {
        let opt = document.createElement('option');
        opt.value = r;
        opt.innerText = `Kolo ${r}`;
        select.appendChild(opt);
    });
    
    select.onchange = renderMatches;
}

function renderMatches() {
    const filter = document.getElementById('round-select').value;
    const container = document.getElementById('matches-list');
    container.innerHTML = '';
    
    const filteredMatches = filter === 'all' 
        ? activeTournament.matches 
        : activeTournament.matches.filter(m => m.round == filter);
    
    filteredMatches.forEach(m => {
        const div = document.createElement('div');
        div.className = `match-row-item ${m.finished ? 'finished' : ''}`;
        
        let infoHtml = `
            <div><strong>Zápas č. ${m.matchNumber || '-'}</strong></div>
            <div class="m-round-badge">Kolo ${m.round}</div>
            <div>Stôl: <input type="number" class="table-input" value="${m.tableNumber || ''}" onchange="updateMatchTable('${m.id}', this.value)" placeholder="-"></div>
        `;
        
        let playersHtml = `
            <div class="${m.winnerId === m.homeId ? 'text-orange font-weight-bold' : ''}">${m.homeName} ${m.finished ? `(${m.homeSets})` : ''}</div>
            <div class="${m.winnerId === m.awayId ? 'text-orange font-weight-bold' : ''}">${m.awayName} ${m.finished ? `(${m.awaySets})` : ''}</div>
        `;
        
        let setsHtml = '';
        for(let i=0; i<activeTournament.format; i++) {
            let existingSet = m.sets[i] || { shorthand: '' };
            setsHtml += `
                <div class="mr-set-wrapper">
                    <div class="mr-set-label">Set ${i+1}</div>
                    <input type="text" class="mr-set-input" data-match="${m.id}" data-set="${i}" onchange="saveInlineMatch('${m.id}', true)" value="${existingSet.shorthand || (existingSet.home? existingSet.home+':'+existingSet.away : '')}">
                </div>
            `;
        }
        
        let actionHtml = '';
        if (m.finished && m.walkover) {
            actionHtml = `<div class="text-orange" style="font-size:0.8rem; margin-bottom:5px;">Kontumácia: ${m.walkover==='home'?m.homeName:m.awayName}</div>`;
        }
        actionHtml += `
            <button class="btn btn-secondary btn-sm w-100" onclick="saveInlineMatch('${m.id}')" style="padding: 5px; font-size: 0.85em;">Uložiť skóre</button>
            <div style="display:flex; justify-content:space-between; gap:2px; margin-top:5px;">
                <button class="btn btn-warning btn-sm" style="flex:1; font-size:0.7em; padding:2px;" onclick="setWalkoverInline('${m.id}', 'home')" title="Skreč Vzdať Domáci">W.O. D</button>
                <button class="btn btn-warning btn-sm" style="flex:1; font-size:0.7em; padding:2px;" onclick="setWalkoverInline('${m.id}', 'away')" title="Skreč Vzdať Hostia">W.O. H</button>
            </div>
        `;
        
        div.innerHTML = `
            <div class="mr-info">${infoHtml}</div>
            <div class="mr-players">${playersHtml}</div>
            <div class="mr-sets">${setsHtml}</div>
            <div class="mr-actions">${actionHtml}</div>
        `;
        container.appendChild(div);
    });
}

// Inline Score Logic
window.updateMatchTable = async (matchId, value) => {
    let m = activeTournament.matches.find(mx => mx.id === matchId);
    if(m) {
        m.tableNumber = value;
        await TournamentDB.update(activeTournament.id, { matches: activeTournament.matches });
    }
};

window.saveInlineMatch = async (matchId, isAutoSave = false) => {
    let m = activeTournament.matches.find(mx => mx.id === matchId);
    if(!m) return;
    
    let wasFinished = m.finished;
    let inputs = document.querySelectorAll(`.mr-set-input[data-match="${matchId}"]`);
    let sets = [];
    let homeWins = 0;
    let awayWins = 0;
    let hasError = false;

    inputs.forEach(inp => {
        let val = inp.value.trim();
        if(val === '') {
            inp.style.borderColor = '';
            return;
        }
        
        let parsed = parseScore(val);
        if(!parsed) {
            if(!isAutoSave) {
                alert(`Chybný formát setu v zápase č. ${m.matchNumber} (použite napr. '7', '-7', alebo '11:7')`);
            }
            inp.style.borderColor = 'red';
            hasError = true;
            return;
        }
        inp.style.borderColor = '';
        sets.push({ ...parsed, shorthand: val });
        if(parsed.home > parsed.away) homeWins++;
        else if (parsed.away > parsed.home) awayWins++;
    });
    
    if(hasError) return;
    
    const targetWins = activeTournament.targetWins;
    if (homeWins < targetWins && awayWins < targetWins) {
        if (!isAutoSave) {
            if(!confirm(`Zápas č. ${m.matchNumber} nie je dopísaný do počtu ${targetWins} víťazných setov. Uložiť len provizórium (ako nedohraný)?`)) {
                return;
            }
        }
        m.finished = false;
    } else {
        m.finished = true;
    }
    
    m.sets = sets;
    m.homeSets = homeWins;
    m.awaySets = awayWins;
    m.walkover = null;
    m.winnerId = homeWins > awayWins ? m.homeId : (awayWins > homeWins ? m.awayId : null);
    
    await TournamentDB.update(activeTournament.id, { matches: activeTournament.matches });
    
    // Ak ide iba o autosave setu, prekreslí tabuľku ale neresetuje DOM zápasov, aby sa predišlo strate focusu klávesnice.
    // Zápas prekreslí iba ak sa zmenil jeho status 'finished' (stal sa víťazným / stratil víťaza) alebo to bol manuálny save kliknutím.
    if (m.finished !== wasFinished || !isAutoSave) {
        renderMatches();
    }
    renderStandings(); // Naživo prepočíta a prekreslí rebríček
    if (m.finished !== wasFinished || !isAutoSave) {
        renderCrossTable();
    }
};

window.setWalkoverInline = async (matchId, winnerSide) => {
    let m = activeTournament.matches.find(mx => mx.id === matchId);
    if(!m) return;
    if(!confirm(`Zadať zápas č. ${m.matchNumber} ako skreč v prospech ${winnerSide === 'home' ? m.homeName : m.awayName}?`)) return;
    
    m.finished = true;
    m.walkover = winnerSide;
    m.sets = [];
    m.homeSets = winnerSide === 'home' ? activeTournament.targetWins : 0;
    m.awaySets = winnerSide === 'away' ? activeTournament.targetWins : 0;
    m.winnerId = winnerSide === 'home' ? m.homeId : m.awayId;
    
    await TournamentDB.update(activeTournament.id, { matches: activeTournament.matches });
    renderMatches();
    renderStandings();
    renderCrossTable();
};

window.scrollToNextMatch = function() {
    let unfinishedRows = Array.from(document.querySelectorAll('.match-row-item:not(.finished)'));
    if (unfinishedRows.length > 0) {
        let target = unfinishedRows[0];
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.style.boxShadow = '0 0 15px var(--orange-primary)';
        target.style.border = '2px solid var(--orange-primary)';
        setTimeout(() => { 
            target.style.boxShadow = '';
            target.style.border = '';
        }, 2000);
    } else {
        alert('Výborne! Všetky zobrazené zápasy sú odohraté.');
    }
};

// == Standings Tab ==
function renderStandings() {
    const standings = calculateStandings(activeTournament.players, activeTournament.matches);
    const tbody = document.getElementById('standings-body');
    tbody.innerHTML = '';
    
    standings.forEach((st, idx) => {
        let bClass = '';
        if (idx === 0) bClass = 'badge badge-gold';
        if (idx === 1) bClass = 'badge badge-silver';
        if (idx === 2) bClass = 'badge badge-bronze';
        
        let numEl = bClass ? `<span class="${bClass}">${idx+1}.</span>` : `<span class="rank-badge">${idx+1}.</span>`;
        
        // Vytvoríme setRatio a ballRatio pre zvedavcov aj ked nezobrazujeme (alebo pridáme tooltip)
        let tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${numEl}</td>
            <td><strong>${st.name}</strong></td>
            <td>${st.matchesPlayed}</td>
            <td>${st.wins}</td>
            <td>${st.losses}</td>
            <td>${st.setsWon} : ${st.setsLost}</td>
            <td><strong>${st.points}</strong></td>
        `;
        tbody.appendChild(tr);
    });
}

function renderCrossTable() {
    const table = document.getElementById('crosstable-element');
    if (!table) return;
    
    const standings = calculateStandings(activeTournament.players, activeTournament.matches);
    let players = activeTournament.players;
    
    let thead = '<thead><tr><th style="position: sticky; left: 0; background: var(--table-blue); z-index: 2; border-right: 2px solid var(--orange-primary); box-shadow: 2px 0 5px rgba(0,0,0,0.3);">Hráč</th>';
    players.forEach((p, i) => {
        let titleName = `${p.firstname||''} ${p.lastname||''}`.trim();
        thead += `<th style="text-align:center; min-width: 45px;" title="${titleName}">${i+1}</th>`;
    });
    thead += '<th style="text-align:center;">Z</th><th style="text-align:center;">V</th><th style="text-align:center;">P</th><th style="text-align:center;">Sety</th><th style="text-align:center;">Body</th><th style="text-align:center;">Poradie</th></tr></thead>';
    
    let tbody = '<tbody>';
    players.forEach((pRow, iRow) => {
        let pStat = standings.find(s => s.id === pRow.id) || { matchesPlayed:0, wins:0, losses:0, setsWon:0, setsLost:0, points:0 };
        let pRank = standings.findIndex(s => s.id === pRow.id) + 1;
        
        let tr = `<tr>
            <td style="white-space: nowrap; position: sticky; left: 0; background: #132435; z-index: 1; border-right: 2px solid var(--orange-primary); box-shadow: 2px 0 5px rgba(0,0,0,0.3);">
                <span class="text-muted" style="margin-right:8px; display:inline-block; width:20px; text-align:right;">${iRow+1}.</span> 
                ${(pRow.firstname||'').charAt(0).toUpperCase()+(pRow.firstname||'').slice(1).toLowerCase()} <strong>${(pRow.lastname||'').charAt(0).toUpperCase()+(pRow.lastname||'').slice(1).toLowerCase()}</strong>
            </td>
        `;
        
        players.forEach((pCol, iCol) => {
            if (iRow === iCol) {
                tr += `<td style="background: rgba(255,255,255,0.08); text-align:center; color: var(--text-muted);">X</td>`;
            } else {
                let match = activeTournament.matches.find(m => 
                    (m.homeId === pRow.id && m.awayId === pCol.id) || 
                    (m.homeId === pCol.id && m.awayId === pRow.id)
                );
                
                let scoreText = '';
                if (match && match.finished) {
                    if (match.homeId === pRow.id) {
                        scoreText = `${match.homeSets}:${match.awaySets}`;
                    } else {
                        scoreText = `${match.awaySets}:${match.homeSets}`;
                    }
                }
                tr += `<td style="text-align:center; font-weight:bold; color: ${scoreText ? 'var(--orange-primary)' : 'inherit'}">${scoreText}</td>`;
            }
        });
        
        tr += `
            <td style="text-align:center; background: rgba(0,0,0,0.2);">${pStat.matchesPlayed}</td>
            <td style="text-align:center; background: rgba(0,0,0,0.2);">${pStat.wins}</td>
            <td style="text-align:center; background: rgba(0,0,0,0.2);">${pStat.losses}</td>
            <td style="text-align:center; white-space:nowrap; background: rgba(0,0,0,0.2);">${pStat.setsWon}:${pStat.setsLost}</td>
            <td style="text-align:center; background: rgba(0,0,0,0.2); color:var(--orange-primary);"><strong>${pStat.points}</strong></td>
            <td style="text-align:center; background: rgba(255,107,0,0.1);"><strong>${pRank}.</strong></td>
        </tr>`;
        
        tbody += tr;
    });
    tbody += '</tbody>';
    
    table.innerHTML = thead + tbody;
}

document.getElementById('btn-end-tournament').addEventListener('click', async () => {
    if(!confirm('Naozaj chcete turnaj vyhodnotiť a vložiť ho natrvalo do archívu? (Nové zápasy už nepôjde pridať)')) return;
    
    // Check if all matches finished
    const allDone = activeTournament.matches.every(m => m.finished);
    if (!allDone && !confirm('Sú tam nedohrané zápasy! Naozaj ukončiť s aktuálnym stavom pre tabuľku?')) {
        return;
    }
    
    const standings = calculateStandings(activeTournament.players, activeTournament.matches);
    
    await TournamentDB.update(activeTournament.id, {
         status: 'archived',
         standings: standings, 
         winnerName: standings[0]?.name 
    });
    
    activeTournament = null;
    switchView('nav-archive');
});


// == Archive ==
async function loadArchive() {
    const list = document.getElementById('archive-list');
    list.innerHTML = '';
    const archives = await TournamentDB.getArchived();
    
    archives.forEach(t => {
        let tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${t.name}</strong></td>
            <td>${new Date(t.date).toLocaleDateString('sk-SK')}</td>
            <td>${t.players.length}</td>
            <td><span class="badge badge-gold">${t.winnerName || '-'}</span></td>
            <td>
                <button class="btn btn-secondary btn-sm" onclick="exportExcelForArchive(${t.id})" title="Export do Excelu"><i class="fa-solid fa-file-excel"></i></button>
                <button class="btn btn-secondary btn-sm" onclick="exportTournamentToFile(${t.id})" title="Export do súboru"><i class="fa-solid fa-file-export"></i></button>
            </td>
        `;
        list.appendChild(tr);
    });
}


// == Exporting ==
window.exportExcelForArchive = async (id) => {
    // V budúcnosti implementácia, pre ukážku export aktívneho
    alert('Na plnú funkciu exportu archívnych treba rozšièrovať, skúste tabuľku v prebiehajúcom turnaji!');
};

document.getElementById('btn-export-excel')?.addEventListener('click', () => {
    const standings = calculateStandings(activeTournament.players, activeTournament.matches);
    const data = standings.map((s, i) => ({
        Poradie: i + 1,
        Meno: s.name,
        'Zápasy': s.matchesPlayed,
        'Výhry': s.wins,
        'Prehry': s.losses,
        'Sety': `${s.setsWon}:${s.setsLost}`,
        'Body': s.points
    }));
    
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Tabuľka");
    XLSX.writeFile(workbook, `${activeTournament.name}_vysledky.xlsx`, { compression: true });
});

// Funkcia pre odstránenie slovenskej diakritiky kvôli limitáciám základného jsPDF fontu
function removeSlovakDiacritics(str) {
    if(!str) return "";
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

document.getElementById('btn-export-pdf')?.addEventListener('click', () => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    let safeTitle = `Vysledkova Listina - ${removeSlovakDiacritics(activeTournament.name)}`;
    doc.text(safeTitle, 14, 15);
    
    const standings = calculateStandings(activeTournament.players, activeTournament.matches);
    const bodyCols = standings.map((s, i) => [
        i + 1, removeSlovakDiacritics(s.name), s.matchesPlayed, s.wins, s.losses, `${s.setsWon}:${s.setsLost}`, s.points
    ]);
    
    doc.autoTable({
        startY: 25,
        head: [['#', 'Hrac', 'Zapasy', 'Vyhry', 'Prehry', 'Sety', 'Body']],
        body: bodyCols,
        theme: 'striped',
        headStyles: { fillColor: [28, 63, 96] }
    });
    
    doc.save(`${activeTournament.name}_vysledky.pdf`);
});


// == CSV Import ==
let csvParsedData = null;

document.getElementById('btn-import-csv').addEventListener('click', () => {
    document.getElementById('csv-file-input').click();
});

document.getElementById('csv-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if(!file) return;
    
    Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: function(results) {
            csvParsedData = results.data;
            if (results.meta.fields.length === 0) {
                alert('Chyba: Nepodarilo sa nájsť hlavičky v CSV súbore. Uistite sa, že používate správny formát s hlavičkami.');
                return;
            }
            openCsvMappingModal(results.meta.fields);
        }
    });
    e.target.value = ''; // reset
});

function openCsvMappingModal(headers) {
    // Populate seasons
    const seasonSelect = document.getElementById('csv-target-season');
    if (seasonSelect) {
        seasonSelect.innerHTML = '';
        let baseYear = parseInt(currentSeason.split('/')[0]) - 2;
        for(let i=0; i<6; i++) {
            let sy = `${baseYear + i}/${baseYear + i + 1}`;
            let opt = document.createElement('option');
            opt.value = sy;
            opt.innerText = sy;
            if(sy === currentSeason) opt.selected = true;
            seasonSelect.appendChild(opt);
        }
    }

    const container = document.getElementById('csv-mapping-container');
    container.innerHTML = '';
    
    const requiredFields = [
        { id: 'f-firstname', label: 'Meno (alebo prázdne ak je spojené)' },
        { id: 'f-lastname', label: 'Priezvisko' },
        { id: 'f-fullname', label: 'Meno a Priezvisko Zlúčené' },
        { id: 'f-regnumber', label: 'Registračné Číslo' },
        { id: 'f-club', label: 'Klub / Oddiel' },
        { id: 'f-year', label: 'Rok Narodenia' },
        { id: 'f-rank', label: 'Poradie (Rebríček pre Aktuálnu Sezónu)' }
    ];
    
    let selectHtmlOptions = `<option value="">-- Ignorovať / Nezadávané --</option>`;
    headers.forEach(h => {
        selectHtmlOptions += `<option value="${h}">${h}</option>`;
    });
    
    requiredFields.forEach(f => {
        let div = document.createElement('div');
        div.className = 'form-group';
        div.style.marginBottom = '0';
        div.innerHTML = `
            <label>${f.label}</label>
            <select id="${f.id}" class="csv-mapping-select">
                ${selectHtmlOptions}
            </select>
        `;
        container.appendChild(div);
    });
    
    // Pokus o automatické spárovanie hlavičiek (fuzzy string match)
    headers.forEach(h => {
        let hl = h.toLowerCase();
        if(hl.includes('meno') && !hl.includes('priez')) document.getElementById('f-firstname').value = h;
        else if(hl.includes('priez')) document.getElementById('f-lastname').value = h;
        else if(hl.includes('reg') || hl.includes('číslo')) document.getElementById('f-regnumber').value = h;
        else if(hl.includes('klub') || hl.includes('oddiel')) document.getElementById('f-club').value = h;
        else if(hl.includes('rok') || hl.includes('narod')) document.getElementById('f-year').value = h;
        else if(hl.includes('poradi') || hl.includes('rebr') || hl.includes('rank')) document.getElementById('f-rank').value = h;
        else if(hl.includes('hráč') || hl.includes('name')) document.getElementById('f-fullname').value = h;
    });

    document.getElementById('modal-csv').classList.remove('hidden');
}

document.getElementById('btn-confirm-import').addEventListener('click', async () => {
    const fFirst = document.getElementById('f-firstname').value;
    const fLast = document.getElementById('f-lastname').value;
    const fFull = document.getElementById('f-fullname').value;
    const fRegNum = document.getElementById('f-regnumber').value;
    const fClub = document.getElementById('f-club').value;
    const fYear = document.getElementById('f-year').value;
    const fRank = document.getElementById('f-rank').value;
    const targetSeason = document.getElementById('csv-target-season').value || currentSeason;
    const rankLevel = document.getElementById('csv-rank-level').value;
    
    if(!fRank && !confirm('Nemáte zvolený stĺpec pre Rebríček. Všetci hráči budú nasadení bez určenia poradia. Pokračovať?')) return;
    if(!fFull && (!fFirst || !fLast)) {
        alert('Musíte spárovať buď Celé Meno, alebo oddelene Meno a Priezvisko!');
        return;
    }

    const existingPlayers = await PlayerDB.getAll();
    let importCount = 0;
    let updateCount = 0;
    
    // Výpočet najvyššieho neregistrovaného čísla (nad 11000) pre túto sezónu
    let maxFreeRank = 10999;
    existingPlayers.forEach(p => {
        let r = p.ranks ? (p.ranks[targetSeason] || 0) : (p.rank || 0);
        if (r >= 11000 && r < 99999 && r > maxFreeRank) {
            maxFreeRank = Math.floor(r);
        }
    });

    for (let row of csvParsedData) {
        let fname = fFirst ? row[fFirst]?.trim() : '';
        let lname = fLast ? row[fLast]?.trim() : '';
        
        if (fFull && row[fFull]) {
            let parts = row[fFull].trim().split(' ');
            if (parts.length > 1) {
                // Slovenský štandard tabuliek je takmer výlučne "PRIEZVISKO Meno"
                lname = parts[0];
                fname = parts.slice(1).join(' ');
            } else {
                lname = parts[0];
            }
        }
        
        if (!fname && !lname) continue;

        let regNum = fRegNum ? row[fRegNum]?.trim() : '';
        let club = fClub ? row[fClub]?.trim() : '';
        let year = fYear ? parseInt(row[fYear]) : null;
        let rankStr = fRank ? row[fRank] : null;
        let pRank = null;
        
        if(rankStr) {
            let parsed = parseFloat(rankStr.replace(',', '.').replace(/[^0-9.]/g, ''));
            if(!isNaN(parsed)) {
                if (rankLevel === 'regional') parsed += 1000;
                else if (rankLevel === 'district') parsed += 10000;
                pRank = parsed;
            }
        }
        
        // Ak nemá rebríček, dostane najnižšie voľné číslo od 11000
        if (pRank === null) {
            maxFreeRank++;
            pRank = maxFreeRank;
        }

        let matchedPlayer = existingPlayers.find(p => 
            p.firstname.toLowerCase() === fname.toLowerCase() && 
            p.lastname.toLowerCase() === lname.toLowerCase()
        );

        if (matchedPlayer) {
            if(!matchedPlayer.ranks) matchedPlayer.ranks = {};
            matchedPlayer.ranks[targetSeason] = pRank;
            if (targetSeason === currentSeason) {
                matchedPlayer.rank = pRank;
            }
            if(club) matchedPlayer.club = club;
            if(regNum) matchedPlayer.regNumber = regNum;
            await PlayerDB.update(matchedPlayer.id, matchedPlayer);
            updateCount++;
        } else {
            let newPlayer = {
                firstname: fname,
                lastname: lname,
                regNumber: regNum,
                club: club,
                year: year || null,
                rank: targetSeason === currentSeason ? pRank : 99999,
                ranks: {}
            };
            newPlayer.ranks[targetSeason] = pRank;
            await PlayerDB.add(newPlayer);
            importCount++;
        }
    }

    document.getElementById('modal-csv').classList.add('hidden');
    csvParsedData = null;
    alert(`Import dokončený!\nNových hráčov: ${importCount}\nZaktualizovaných rebríčkov v tejto sezóne: ${updateCount}`);
    loadPlayersDB();
});

window.exportActiveTournament = async () => {
    if (!activeTournament) return;
    exportTournamentToFile(activeTournament.id);
};

window.exportTournamentToFile = async (id) => {
    try {
        const tournament = await db.tournaments.get(id);
        if (!tournament) return;
        
        // Vymastenie interneho ID z db aby sme ho neukladali
        const exportData = { ...tournament };
        delete exportData.id;
        
        const dataStr = JSON.stringify(exportData, null, 2);
        const blob = new Blob([dataStr], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement("a");
        a.href = url;
        let safeName = (tournament.name || "turnaj").replace(/[^a-zA-Z0-9_-]/g, "_");
        a.download = `${safeName}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    } catch (err) {
        alert("Chyba pri exporte turnaja: " + err.message);
    }
};

window.importTournamentFromFile = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const data = JSON.parse(e.target.result);
            
            // Validacia
            if (!data.name || !data.players || !data.matches) {
                alert("Neplatný súbor s turnajom.");
                return;
            }
            
            const act = await TournamentDB.getActive();

            if (data.status === 'archived') {
                if (!act) {
                    if (confirm("Upozornenie: Importovaný turnaj bol už predtým archivovaný (uzavretý).\nChcete ho teraz otvoriť ako Prebiehajúci turnaj, aby ste si ho mohli prezrieť alebo upraviť? (Ak dáte Zrušiť, načíta sa len priamo do Archívu).")) {
                        data.status = 'active';
                    }
                } else {
                    alert("Turnaj pochádza z archívu a bol pridaný priamo do Vášho archívu (máte práve rozohraný iný aktívny turnaj).");
                }
            } else if (data.status === 'active') {
                if (act) {
                    alert("Importovaný turnaj je označený ako aktívny, ale vy už máte rozohraný iný aktívny turnaj. Ukončite prosím prítomný prebiehajúci turnaj pred importovaním ďalšieho.");
                    return;
                }
            } else if (!data.status) {
                // Pre istotu ak by status chýbal
                if (!act) {
                    data.status = 'active';
                } else {
                    data.status = 'archived';
                }
            }
            
            // Uloženie
            await TournamentDB.add(data);
            alert("Turnaj úspešne importovaný.");
            
            // Refresh
            if (data.status === 'active') {
                switchView('nav-active');
            } else {
                switchView('nav-archive');
            }
        } catch (err) {
            alert("Chyba pri importe turnaja: Súbor nie je platný JSON (" + err.message + ")");
        }
    };
    reader.readAsText(file);
    event.target.value = ''; // Reset, aby sme mohli vybrať aj ten istý súbor znova
};

// Archive View
window.loadArchive = async function() {
    const list = document.getElementById('archive-list');
    if(!list) return;
    list.innerHTML = '';
    
    let archives = await TournamentDB.getArchived();
    
    if (archives.length === 0) {
        list.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding: 2rem;">V archíve zatiaľ nie sú žiadne turnaje.</td></tr>';
        return;
    }
    
    archives.forEach(t => {
        let standings = [];
        if (t.players && t.matches) {
            standings = calculateStandings(t.players, t.matches);
        }
        let winnerStr = standings.length > 0 ? standings[0].name : '-';
        let pcnt = t.players ? t.players.length : '-';
        let dDate = t.date ? new Date(t.date).toLocaleDateString() : '-';
        
        let tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${t.name}</strong></td>
            <td>${dDate}</td>
            <td>${pcnt}</td>
            <td><span class="badge badge-gold"><i class="fa-solid fa-trophy"></i> ${winnerStr}</span></td>
            <td>
                <button class="btn btn-secondary btn-sm" onclick="exportTournamentToFile('${t.id}')" title="Export dát .json"><i class="fa-solid fa-download"></i></button>
                <button class="btn btn-danger btn-sm" onclick="deleteArchiveTournament('${t.id}')" title="Trvalo zmazať vzácny archív"><i class="fa-solid fa-trash"></i></button>
            </td>
        `;
        list.appendChild(tr);
    });
};

window.deleteArchiveTournament = async function(id) {
    if (confirm('Upozornenie: Tento archívny turnaj sa natrvalo vymaže bez akejkoľvek možnosti neskoršieho obnovenia. Pokračovať v mazaní?')) {
        await TournamentDB.delete(id);
        alert('Archívny turnaj bol úspešne vymazaný.');
        loadArchive();
    }
};

// Initialization
switchView('nav-active');

