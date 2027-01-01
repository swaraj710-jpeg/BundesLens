"""BundesLens public season-snapshot ETL. Run from the repository root.
Sources are recorded below. Archived files are cached for reproducibility.
"""
import csv, io, json, os, re, time, unicodedata, zipfile, urllib.request as http
from pathlib import Path
from collections import defaultdict, Counter
from datetime import date, datetime
from concurrent.futures import ThreadPoolExecutor
import pandas as pd
CACHE=Path('analysis/.cache');CACHE.mkdir(parents=True,exist_ok=True)
OUT=Path('public/data');OUT.mkdir(parents=True,exist_ok=True)

def fetch(url,path,refresh=False):
    path=Path(path)
    if path.exists() and not refresh: return path.read_bytes()
    data=http.urlopen(http.Request(url,headers={'User-Agent':'BundesLens/1.0 public research'}),timeout=50).read();path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(data);return data

def norm(s):return re.sub(r'[^a-z0-9]','',unicodedata.normalize('NFKD',str(s).lower()).encode('ascii','ignore').decode())
# Canonical Football-Data identity, display name, code, ESPN ID, source aliases.
CLUBS=[('Bayern Munich','Bayern München','FCB',132,'FC Bayern München|Bayern Munich'),('Leverkusen','Bayer Leverkusen','B04',131,'Bayer 04 Leverkusen|Bayer Leverkusen'),('Dortmund','Borussia Dortmund','BVB',124,'Borussia Dortmund'),('Ein Frankfurt','Eintracht Frankfurt','SGE',125,'Eintracht Frankfurt|Eint Frankfurt'),('RB Leipzig','RB Leipzig','RBL',11420,'RasenBallsport Leipzig'),('Stuttgart','VfB Stuttgart','VFB',134,'VfB Stuttgart'),('Freiburg','SC Freiburg','SCF',126,'SC Freiburg'),('Mainz','Mainz 05','M05',2950,'1. FSV Mainz 05|Mainz 05'),("M'gladbach",'Borussia M’gladbach','BMG',268,'Borussia Mönchengladbach|Borussia M.Gladbach|Gladbach'),('Wolfsburg','VfL Wolfsburg','WOB',138,'VfL Wolfsburg'),('Union Berlin','Union Berlin','FCU',598,'1. FC Union Berlin'),('Hoffenheim','TSG Hoffenheim','TSG',7911,'TSG Hoffenheim'),('Augsburg','FC Augsburg','FCA',3841,'FC Augsburg'),('Werder Bremen','Werder Bremen','SVW',137,'SV Werder Bremen'),('Bochum','VfL Bochum','BOC',121,'VfL Bochum'),('Heidenheim','1. FC Heidenheim','FCH',6418,'1. FC Heidenheim 1846|FC Heidenheim'),('St Pauli','FC St. Pauli','STP',270,'FC St. Pauli|St. Pauli'),('Holstein Kiel','Holstein Kiel','KSV',7884,'Holstein Kiel'),('FC Koln','1. FC Köln','KOE',122,'1. FC Köln|FC Cologne|Köln'),('Darmstadt','Darmstadt 98','D98',3812,'SV Darmstadt 98|Darmstadt 98'),('Hamburg','Hamburger SV','HSV',127,'Hamburger SV'),('Elversberg','SV Elversberg','ELV',10388,'SV 07 Elversberg'),('Paderborn','SC Paderborn','SCP',3307,'SC Paderborn 07'),('Schalke 04','Schalke 04','S04',133,'FC Schalke 04')]
CLUBS.extend([('Hertha','Hertha BSC','BSC',129,'Hertha Berlin|Hertha BSC Berlin'),('Bielefeld','Arminia Bielefeld','DSC',2506,'DSC Arminia Bielefeld'),('Greuther Furth','SpVgg Greuther Fürth','SGF',3070,'Greuther Fuerth|SpVgg Greuther Fürth')])
ALIASES={norm(v):r[0] for r in CLUBS for v in [r[0],r[1],r[2],*r[4].split('|')]}
ALIASES.update({norm(alias):canonical for canonical,values in {
    'Hannover 96':['Hannover'],
    'Dynamo Dresden':['SG Dynamo Dresden','Dresden'],
    'Fortuna Dusseldorf':['Fortuna Düsseldorf','Fortuna Duesseldorf'],
    'Kaiserslautern':['1. FC Kaiserslautern','FC Kaiserslautern'],
    'Nurnberg':['1. FC Nürnberg','FC Nürnberg','Nuernberg'],
    'Karlsruhe':['Karlsruher SC'],
    'Magdeburg':['1. FC Magdeburg','FC Magdeburg'],
    'Preussen Munster':['SC Preußen Münster','Preußen Münster','Preussen Münster','Munster'],
    'Braunschweig':['Eintracht Braunschweig']
}.items() for alias in [canonical,*values]})
def ident(s):return ALIASES.get(norm(s),s)

def datasets():
    specs=[('matches','fahrisyaifullah/european-football-leagues-match-statistics-dataset','bundesliga_raw.csv'),('scouting','hubertsidorowicz/football-players-stats-2024-2025','players_data_light-2024_2025.csv'),('scouting23','mamounkabbaj/2023-2024-big-5-european-soccer-player-statistics','big_5_players_stats_2023_2024.csv'),('players25','chuongtrinh/top-5-league-individual-stats-season-20252026','PERFECT_scouting_data_2026.csv'),('players26','hiuhiuthen/understat-player-league-2025-26','understat_player_league_2025_26.csv')]
    for key,slug,file in specs:
        root=CACHE/key
        if (root/file).exists():continue
        try:
            z=zipfile.ZipFile(io.BytesIO(fetch('https://api.kaggle.com/v1/datasets/download/'+slug,CACHE/(key+'.zip'))));root.mkdir(exist_ok=True)
            for name in z.namelist():
                if name.endswith('.csv'):(root/Path(name).name).write_bytes(z.read(name))
        except Exception as e:print('Optional supporting archive:',key,str(e))
    fetch('https://raw.githubusercontent.com/vibedatascience/understat_players_aggregated/main/understat_players_aggregated_2014_td.csv',CACHE/'players')

def read_matches(year):
    y=str(year);fetch('https://www.football-data.co.uk/mmz4281/'+y[2:]+str(year+1)[2:]+'/D1.csv',CACHE/y)
    df=pd.read_csv(CACHE/y,encoding='utf-8-sig',encoding_errors='replace').dropna(subset=['FTHG','FTAG','HomeTeam','AwayTeam']);out=[]
    for i,r in enumerate(df.to_dict('records')):
        g={'h':r['HomeTeam'],'a':r['AwayTeam'],'hg':int(r['FTHG']),'ag':int(r['FTAG']),'date':pd.to_datetime(r['Date'],dayfirst=True,format='mixed').strftime('%Y-%m-%d'),'md':i//9+1}
        for k,col in [('hs','HS'),('as','AS'),('hst','HST'),('ast','AST')]:g[k]=int(0 if pd.isna(r.get(col)) else r[col])
        if not pd.isna(r.get('HxG')):g.update(hx=float(r['HxG']),ax=float(r['AxG']))
        out.append(g)
    return out

def players_for(y):
    out=[]
    if y==2024:
        folder=CACHE/('scouting' if y==2024 else 'scouting23');files=sorted(folder.glob('*.csv'));file=next((f for f in files if 'light'in f.name),files[0] if files else None)
        if file:
            df=pd.read_csv(file,encoding='utf-8',encoding_errors='replace');df=df[df.Comp.str.contains('Bundesliga',na=False)]
            for i,r in enumerate(df.fillna(0).to_dict('records')):
                try:out.append(dict(id=str(y)+'p'+str(i),name=r['Player'],club=ident(r['Squad']),pos=r['Pos'].split(',')[0],g=int(r['Gls']),xg=float(r['xG']),xa=float(r['xA']),minutes=int(str(r['Min']).replace(',','')),shots=int(r['Sh']),kp=int(r['KP']),npxg=float(r['npxG']),assists=int(r['Ast']),prog=float(r['PrgP']),sca=float(r['SCA']),rec=float(r['Recov'])))
                except (ValueError,KeyError):continue
            if out:return out,'FBref season archive · observed per-90 metrics'
    if y==2025:
        df=pd.read_csv(next((CACHE/'players25').glob('*.csv')));df=df[df.league=='GER-Bundesliga'];u=pd.read_csv(next((CACHE/'players26').glob('*.csv')));u=u[u.league=='Bundesliga'];under={norm(r['player_name']):r for r in u.to_dict('records')}
        for i,r in enumerate(df.fillna(0).to_dict('records')):
            p=under.get(norm(r['player']),{});out.append(dict(id='25p'+str(i),name=r['player'],club=ident(r['team']),pos=r['pos_'].split(',')[0],g=int(r['Performance_Gls']),xg=round(float(p.get('xg',r['xg_under'] or r['expectedGoals'])),4),xa=round(float(p.get('xa',r['xa_under'] or r['expectedAssists'])),4),minutes=int(r['Playing Time_Min']),shots=int(r['Standard_Sh']),kp=int(r['keyPasses']),npxg=round(float(p.get('npxg',r['np_xg_under'])),4),assists=int(r['Performance_Ast']),rec=int(r['ballRecovery'])))
        return out,'FBref / Understat season archive · progression and creation proxies'
    df=pd.read_csv(CACHE/'players');df=df[(df.league=='Bundesliga')&(df.year==y)];
    for _,r in df.iterrows():out.append(dict(id=str(r.id),name=r.player_name,club=ident(r.team_title.split(',')[-1]),pos={'F':'FW','M':'MF','D':'DF','GK':'GK'}.get(r.position.split()[0],'MF'),g=int(r.goals),xg=round(r.xG,4),xa=round(r.xA,4),minutes=int(r.time),shots=int(r.shots),kp=int(r.key_passes),npxg=round(r.npxG,4),assists=int(r.assists)))
    if y==2023:
        advanced=pd.read_csv(CACHE/'scouting23'/'big_5_players_stats_2023_2024.csv');stats={norm(v['Player']):v for v in advanced[advanced.Competition.str.contains('Bundesliga')].fillna(0).to_dict('records')}
        for p in out:
            if norm(p['name']) in stats:p['prog']=int(stats[norm(p['name'])]['Progression_PrgP'])
    return out,'Understat / FBref season archive'

def goal_name(name,players,club):
    name=name.strip();matches=[p['name'] for p in players if p['club']==club and (norm(p['name'])==norm(name) or (norm(p['name'].split()[-1])==norm(name.split()[-1]) and norm(p['name'])[0]==norm(name)[0]))];return matches[0] if len(matches)==1 else name

def build_season(y,archive=True):
        all_matches={yr:read_matches(yr) for yr in range(y-3,y+1)};adv=pd.read_csv(CACHE/'matches'/'bundesliga_raw.csv')
        season=all_matches[y];ids={m[k]for m in season for k in ['h','a']};assert len(ids)==18
        clubs=[dict(id=c[0],name=c[1],short=c[2],logo='/crests/'+c[2]+'.png') for c in CLUBS if c[0]in ids]
        def crest(c):
            meta=next(r for r in CLUBS if r[0]==c['id']);fetch('https://a.espncdn.com/i/teamlogos/soccer/500/'+str(meta[3])+'.png','public'+c['logo'])
        with ThreadPoolExecutor(max_workers=8)as pool:list(pool.map(crest,clubs))
        p,source=players_for(y);ol=json.loads(fetch('https://api.openligadb.de/getmatchdata/bl1/'+str(y),CACHE/('ol'+str(y))));lookup={(ident(m['team1']['teamName']),ident(m['team2']['teamName'])):m for m in ol};xdata={(ident(r['home_team']),ident(r['away_team'])):r for r in adv[adv.season_id==y].to_dict('records')}
        for m in season:
            r=xdata.get((m['h'],m['a']));
            if r:
                for k,field in [('hx','home_xg'),('ax','away_xg'),('hxp','home_expected_points'),('axp','away_expected_points'),('hpp','home_ppda'),('app','away_ppda'),('hnp','home_np_xg'),('anp','away_np_xg')]:m[k]=round(float(r[field]),5) if not pd.isna(r[field]) else None
            if 'hx' not in m:raise ValueError('Missing recorded xG: '+str(m))
            g=lookup.get((m['h'],m['a']));counts=Counter()
            if g:
                m['md']=g['group']['groupOrderID'];sh=sa=0
                for e in sorted(g['goals'],key=lambda e:(e['scoreTeam1']+e['scoreTeam2'])):
                    side=m['h'] if e['scoreTeam1']>sh else m['a'];sh,sa=e['scoreTeam1'],e['scoreTeam2'];name=e.get('goalGetterName')
                    if e.get('isOwnGoal') or not name:continue
                    counts[goal_name(name,p,side),side]+=1
            m['scorers']=[[name,club,count]for (name,club),count in counts.items()]
        season.sort(key=lambda m:(m['md'],m['date']));xsource='Observed Understat match xG, non-penalty xG, PPDA and shot-distribution xPts.'
        assert len(clubs)==18 and len(season)==306 and all(sum(g['md']==d for g in season)==9 for d in range(1,35)),f'Incomplete schedule for {y}'
        history=[{k:m[k] for k in ['h','a','hg','ag','date','md']} for yr in range(y-3,y) for m in all_matches[yr]];prior=all_matches[y-1]
        output=dict(year=str(y),clubs=sorted(clubs,key=lambda c:c['name']),matches=season,history=history,players=p,playerSource=source,updated=max(m['date']for m in season),prevAvg=sum(m['hg']+m['ag']for m in prior)/len(prior),xgSource=xsource)
        if archive:(OUT/(str(y)+'.json')).write_text(json.dumps(output,ensure_ascii=False,separators=(',',':'),allow_nan=False))
        print(y,'verified 18 clubs, 34 complete matchdays, 306 fixtures',flush=True);return output
def _live_football_data(year):
    code=f'{str(year)[-2:]}{str(year+1)[-2:]}'
    try:
        path=CACHE/(str(year)+'-live.csv')
        fetch(f'https://www.football-data.co.uk/mmz4281/{code}/D1.csv',path,refresh=True)
        frame=pd.read_csv(path,encoding='utf-8-sig',encoding_errors='replace')
        rows={}
        for r in frame.to_dict('records'):
            home,away=r.get('HomeTeam'),r.get('AwayTeam')
            if not isinstance(home,str) or not isinstance(away,str):continue
            try: hg,ag=int(r['FTHG']),int(r['FTAG'])
            except (TypeError,ValueError):continue
            def number(key):
                try:
                    value=float(r[key])
                    return value if pd.notna(value) else None
                except (KeyError,TypeError,ValueError):return None
            rows[(ident(home),ident(away))]={
                'hg':hg,'ag':ag,
                'hx':number('HxG'),'ax':number('AxG'),
                'hs':number('HS'),'as':number('AS'),
                'hst':number('HST'),'ast':number('AST')
            }
        print(f'Football-Data.co.uk 2026/27: {len(rows)} completed results; optional match statistics retained where published.',flush=True)
        return rows
    except Exception as e:
        print('Warning: Football-Data.co.uk unavailable for 2026/27; using OpenLigaDB results and leaving missing metrics unavailable:',repr(e),flush=True)
        return {}

def _openligadb_live(year):
    url=f'https://api.openligadb.de/getmatchdata/bl1/{year}'
    try:
        raw=fetch(url,CACHE/('ol'+str(year)+'-live.json'),refresh=True)
        games=json.loads(raw)
        if not isinstance(games,list) or not games:raise ValueError('OpenLigaDB returned no Bundesliga fixtures')
        return games
    except Exception as e:
        raise RuntimeError(f'OpenLigaDB fixture/result source failed for {year}: {e}') from e

def _import_player_metrics(year,club_ids):
    """Load an optional locally supplied player-stat export; never scrape a vendor site.

    Place analysis/player_metrics_2026.csv or .json in the canonical schema:
    season,id,name,club,pos,minutes plus optional g/xg/xa/shots/kp/npxg/assists/
    prog/sca/rec/recoveries/clearances/tackles/tacklesWon/interceptions/blocks/
    dribbledPast/errorsLeadingToShot/fouls/duelsWon/saves/shotsOnTargetAgainst/
    cleanSheets/goalsAgainst/boxTouches/subRole/position/teamPossShare.
    Clubs use canonical ETL IDs, pos is DF/MF/FW/GK, and teamPossShare is a real
    0..1 share. FotMob or Statz AI exports must be reviewed and mapped to these
    names by the user; no FBref Opta-stat scraper is run.
    """
    json_path=Path('analysis')/f'player_metrics_{year}.json'
    csv_path=Path('analysis')/f'player_metrics_{year}.csv'
    if json_path.exists():
        payload=json.loads(json_path.read_text(encoding='utf-8'))
        rows=payload.get('players',[]) if isinstance(payload,dict) else payload
    elif csv_path.exists():
        with csv_path.open(encoding='utf-8-sig',newline='') as source:
            rows=list(csv.DictReader(source))
    else:
        return []
    if not isinstance(rows,list):raise ValueError(f'Player export must contain an array of records: {json_path if json_path.exists() else csv_path}')
    fields=('g','xg','xa','shots','kp','npxg','assists','prog','sca','rec','recoveries','clearances','tackles','tacklesWon','interceptions','blocks','dribbledPast','errorsLeadingToShot','fouls','duelsWon','saves','shotsOnTargetAgainst','cleanSheets','goalsAgainst','boxTouches','teamPossShare')
    valid_positions={'DF','MF','FW','GK'}
    result=[]
    for index,row in enumerate(rows):
        if not isinstance(row,dict):raise ValueError(f'Player export row {index+1} is not an object')
        season=str(row.get('season','')).strip()
        if season not in {str(year),f'{year}/{str(year+1)[-2:]}',f'{year}-{str(year+1)[-2:]}'}:
            raise ValueError(f'Player export row {index+1} has unsupported season {season!r}')
        club=ident(str(row.get('club','')).strip())
        position=str(row.get('pos','')).strip().upper()
        try:minutes=int(float(row['minutes']))
        except (KeyError,TypeError,ValueError) as e:raise ValueError(f'Player export row {index+1} needs numeric minutes') from e
        if not row.get('id') or not row.get('name') or club not in club_ids or position not in valid_positions or minutes<=0:
            raise ValueError(f'Player export row {index+1} requires id, name, canonical club, DF/MF/FW/GK pos, and positive minutes')
        player={'id':str(row['id']).strip(),'name':str(row['name']).strip(),'club':club,'pos':position,'minutes':minutes}
        for field in ('subRole','position'):
            value=row.get(field)
            if value is not None and str(value).strip():player[field]=str(value).strip()
        for field in fields:
            value=row.get(field)
            if value is None or str(value).strip()=='':continue
            try:number=float(value)
            except (TypeError,ValueError) as e:raise ValueError(f'Player export row {index+1} has nonnumeric {field}') from e
            if not pd.notna(number):continue
            if field=='teamPossShare' and not 0<=number<=1:
                raise ValueError(f'Player export row {index+1} teamPossShare must be between 0 and 1')
            player[field]=number
        result.append(player)
    if len({player['id'] for player in result})!=len(result):raise ValueError('Player export contains duplicate IDs')
    print(f'Imported {len(result)} observed {year}/{str(year+1)[-2:]} player records from the local canonical export.',flush=True)
    return result

def build_live_season(year=2026,archive=True):
    if year!=2026:raise ValueError('The in-progress-season adapter currently supports 2026/27 only')
    primary=os.getenv('BUNDESLENS_LIVE_SOURCE','openligadb').strip().lower()
    if primary not in {'openligadb','football-data'}:
        raise ValueError('BUNDESLENS_LIVE_SOURCE must be openligadb or football-data')
    # OpenLigaDB provides the round and complete fixture list; Football-Data
    # enriches completed matches, but is never required for standings. The
    # source flag selects result precedence; OpenLigaDB remains the fixture map.
    games=_openligadb_live(year)
    football=_live_football_data(year)
    known={c[0]:c for c in CLUBS}
    names={}
    completed=[];scheduled=[]
    unmatched=set(football)
    for game in games:
        try:
            home=ident(game['team1']['teamName']);away=ident(game['team2']['teamName'])
            day=int(game['group']['groupOrderID'])
            date_value=(game.get('matchDateTimeUTC') or game['matchDateTime'])[:10]
            datetime.strptime(date_value,'%Y-%m-%d')
        except (KeyError,TypeError,ValueError) as e:
            raise ValueError(f'Invalid OpenLigaDB fixture record: {game!r}') from e
        names[home]=game['team1']['teamName'];names[away]=game['team2']['teamName']
        goals=football.get((home,away))
        if goals:unmatched.discard((home,away))
        final=next((r for r in game.get('matchResults',[]) if r.get('resultTypeKind')=='After90Minutes'),None)
        openliga_result=(
            {'hg':int(final['pointsTeam1']),'ag':int(final['pointsTeam2'])}
            if game.get('matchIsFinished') and final is not None else None
        )
        result=(goals if primary=='football-data' and goals is not None else
                openliga_result if openliga_result is not None else goals)
        is_played=result is not None
        if is_played:
            stats=goals or {}
            match={'h':home,'a':away,'hg':result['hg'],'ag':result['ag'],'date':date_value,'md':day,
                   'hs':stats.get('hs'),'as':stats.get('as'),'hst':stats.get('hst'),'ast':stats.get('ast'),
                   'hx':stats.get('hx'),'ax':stats.get('ax'),'scorers':[]}
            scores=sorted(game.get('goals',[]),key=lambda e:(e.get('scoreTeam1',0)+e.get('scoreTeam2',0),e.get('matchMinute',0)))
            counts=Counter()
            for event in scores:
                scorer=event.get('goalGetterName')
                if event.get('isOwnGoal') or not scorer:continue
                side=home if event.get('scoringTeamId')==game['team1'].get('teamId') else away
                counts[(scorer,side)]+=1
            match['scorers']=[[player,club,count] for (player,club),count in counts.items()]
            completed.append(match)
        else:
            scheduled.append({'h':home,'a':away,'date':date_value,'md':day,'status':'scheduled'})
    if unmatched:
        print(f'Warning: {len(unmatched)} Football-Data result(s) had no exact OpenLigaDB fixture match; OpenLigaDB results remain included and unmatched metrics are unavailable.',flush=True)
    clubs=[]
    for club_id,source_name in names.items():
        meta=known.get(club_id)
        clubs.append({'id':club_id,'name':meta[1] if meta else source_name,'short':meta[2] if meta else ''.join(x[0] for x in source_name.split()[:3]).upper()[:3],
                      'logo':'/crests/'+meta[2]+'.png' if meta else ''})
    if len(clubs)!=18:raise ValueError(f'OpenLigaDB returned {len(clubs)} distinct clubs; expected 18')
    keys=[(m['md'],m['date'],m['h'],m['a']) for m in completed+scheduled]
    if len(keys)!=len(set(keys)):raise ValueError('OpenLigaDB returned duplicate Bundesliga fixtures')
    if len(completed)+len(scheduled)>306:raise ValueError('OpenLigaDB returned more than 306 fixtures')
    completed.sort(key=lambda m:(m['md'],m['date'],m['h']))
    scheduled.sort(key=lambda m:(m['md'],m['date'],m['h']))
    prior_path=OUT/'2025.json'
    if not prior_path.exists():raise FileNotFoundError('public/data/2025.json is required for the documented prior-season model and history')
    prior_doc=json.loads(prior_path.read_text(encoding='utf-8'))
    history=[]
    for old_year in range(2023,2026):
        source=OUT/(str(old_year)+'.json')
        doc=prior_doc if old_year==2025 else json.loads(source.read_text(encoding='utf-8'))
        history.extend({k:m[k] for k in ['h','a','hg','ag','date','md']} for m in doc['matches'])
    played_xg=sum(m['hx'] is not None and m['ax'] is not None for m in completed)
    players=_import_player_metrics(year,set(names))
    defense_fields=('clearances','tackles','tacklesWon','interceptions','blocks','recoveries','rec','dribbledPast','errorsLeadingToShot','fouls')
    defensive_available={field:any(isinstance(player.get(field), (int,float)) for player in players) for field in defense_fields}
    if played_xg<len(completed):
        print(f'Warning: 2026/27 xG is available for {played_xg}/{len(completed)} completed matches; unavailable match values remain null.',flush=True)
    if not players:print('Warning: no 2026/27 player export was provided; player metrics are unavailable, not zero.',flush=True)
    print('Warning: no 2026/27 observed PPDA or team-possession metrics were fetched; those fields remain unavailable unless supplied in a reviewed local export.',flush=True)
    status='completed' if len(completed)==306 and not scheduled else 'in_progress'
    xg_source=('Football-Data.co.uk HxG/AxG fields; observed values only.' if played_xg==len(completed) and completed else
               f'Football-Data.co.uk HxG/AxG fields where published ({played_xg}/{len(completed)} completed matches); remaining values unavailable.')
    player_source=('Locally supplied, observed 2026/27 player metrics export.' if players else
                   'Unavailable: 2026/27 player metrics have not been supplied; no player statistics are inferred.')
    now=datetime.now().astimezone().isoformat(timespec='seconds')
    output={
        'year':str(year),'status':status,'lastUpdated':now,'updated':max((m['date'] for m in completed),default=None),
        'clubs':sorted(clubs,key=lambda c:c['name']),'matches':completed,'fixtures':scheduled,'history':history,
        'players':players,'playerSource':player_source,'xgSource':xg_source,
        'availability':{'xg':bool(completed) and played_xg==len(completed),'ppda':False,'players':bool(players),'playerMetrics':bool(players),'defensiveMetrics':any(defensive_available.values()),'possession':any(isinstance(p.get('teamPossShare'),(int,float)) for p in players)},
        'defensiveAvailability':defensive_available,
        'sources':{'fixturesAndRound':'OpenLigaDB · https://api.openligadb.de/getmatchdata/bl1/2026',
                   'results':f'{primary} results preferred when available; the other source is the fallback.',
                   'metrics':'Football-Data.co.uk HxG/AxG only; missing values remain null. PPDA and current player metrics unavailable.',
                   'model':'2025/26 archived predictor; promoted/limited-history clubs use neutral-shrinkage priors.'},
        'research':prior_doc['research'],'researchSourceYear':'2025',
        'prevAvg':sum(m['hg']+m['ag'] for m in prior_doc['matches'])/max(1,len(prior_doc['matches']))
    }
    if archive:
        target=OUT/(str(year)+'.json');temporary=target.with_suffix('.json.tmp')
        temporary.write_text(json.dumps(output,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf-8')
        temporary.replace(target)
    print(f'{year}/{str(year+1)[-2:]}: {len(completed)} completed matches, {len(scheduled)} scheduled fixtures, {len(clubs)} clubs; xG {played_xg}/{len(completed)}, PPDA/player metrics unavailable.',flush=True)
    return output

def main(argv=None):
    import argparse
    parser=argparse.ArgumentParser(description='Build BundesLens season snapshots')
    parser.add_argument('--season',type=int,help='Refresh the in-progress season (currently 2026/27)')
    args=parser.parse_args(argv)
    if args.season is not None:
        build_live_season(args.season)
        return
    datasets()
    for y in range(2021,2026):build_season(y)
if __name__=='__main__':main()
