/*
 * MLB starter data — hand-curated, ~65 players clustered around a few franchises
 * so they connect as teammates. Season keys = calendar season (2023 = 2023 season).
 * Current through the 2025 season. Mid-season trades list the year on both teams.
 * Format: "Full Name|POS|TIER|TEAM:from-to,TEAM:from-to|alias;alias"
 */
(function (root) {
  const teams = {
    ARI: { name: 'Arizona Diamondbacks', colors: ['#A71930', '#E3D4AD'] },
    ATL: { name: 'Atlanta Braves', colors: ['#13274F', '#CE1141'] },
    BAL: { name: 'Baltimore Orioles', colors: ['#DF4601', '#000'] },
    BOS: { name: 'Boston Red Sox', colors: ['#BD3039', '#fff'] },
    CHC: { name: 'Chicago Cubs', colors: ['#0E3386', '#fff'] },
    CWS: { name: 'Chicago White Sox', colors: ['#27251F', '#C4CED4'] },
    CIN: { name: 'Cincinnati Reds', colors: ['#C6011F', '#fff'] },
    CLE: { name: 'Cleveland Guardians', colors: ['#00385D', '#E50022'] },
    COL: { name: 'Colorado Rockies', colors: ['#33006F', '#C4CED4'] },
    DET: { name: 'Detroit Tigers', colors: ['#0C2340', '#FA4616'] },
    HOU: { name: 'Houston Astros', colors: ['#002D62', '#EB6E1F'] },
    KC: { name: 'Kansas City Royals', colors: ['#004687', '#BD9B60'] },
    LAA: { name: 'Los Angeles Angels', colors: ['#BA0021', '#fff'] },
    LAD: { name: 'Los Angeles Dodgers', colors: ['#005A9C', '#fff'] },
    MIA: { name: 'Miami Marlins', colors: ['#00A3E0', '#000'] },
    FLA: { name: 'Florida Marlins', colors: ['#00A3A7', '#000'] },
    MIL: { name: 'Milwaukee Brewers', colors: ['#12284B', '#FFC52F'] },
    MIN: { name: 'Minnesota Twins', colors: ['#002B5C', '#D31145'] },
    NYM: { name: 'New York Mets', colors: ['#002D72', '#FF5910'] },
    NYY: { name: 'New York Yankees', colors: ['#0C2340', '#fff'] },
    OAK: { name: 'Oakland Athletics', colors: ['#003831', '#EFB21E'] },
    PHI: { name: 'Philadelphia Phillies', colors: ['#E81828', '#fff'] },
    PIT: { name: 'Pittsburgh Pirates', colors: ['#27251F', '#FDB827'] },
    SD: { name: 'San Diego Padres', colors: ['#2F241D', '#FFC425'] },
    SF: { name: 'San Francisco Giants', colors: ['#FD5A1E', '#27251F'] },
    SEA: { name: 'Seattle Mariners', colors: ['#0C2C56', '#005C5C'] },
    STL: { name: 'St. Louis Cardinals', colors: ['#C41E3A', '#fff'] },
    TB: { name: 'Tampa Bay Rays', colors: ['#092C5C', '#8FBCE6'] },
    TEX: { name: 'Texas Rangers', colors: ['#003278', '#C0111F'] },
    TOR: { name: 'Toronto Blue Jays', colors: ['#134A8E', '#fff'] },
    WSN: { name: 'Washington Nationals', colors: ['#AB0003', '#fff'] },
    MON: { name: 'Montreal Expos', colors: ['#003087', '#E4002B'] },
  };

  const rawPlayers = [
    // Yankees
    "Derek Jeter|SS|1|NYY:1995-2014|The Captain",
    "Alex Rodriguez|3B|1|SEA:1994-2000,TEX:2001-2003,NYY:2004-2016|A-Rod",
    "Mariano Rivera|P|1|NYY:1995-2013|Mo",
    "Aaron Judge|OF|1|NYY:2016-2025",
    "Giancarlo Stanton|OF|1|MIA:2010-2017,NYY:2018-2025",
    "Gerrit Cole|P|1|PIT:2013-2017,HOU:2018-2019,NYY:2020-2025",
    "Juan Soto|OF|1|WSN:2018-2022,SD:2022-2023,NYY:2024,NYM:2025",
    "CC Sabathia|P|1|CLE:2001-2008,MIL:2008,NYY:2009-2019|C.C. Sabathia",
    "Robinson Cano|2B|1|NYY:2005-2013,SEA:2014-2018,NYM:2019-2022,SD:2022,ATL:2022|Robinson Canó",
    "Mark Teixeira|1B|2|TEX:2003-2007,ATL:2007-2008,LAA:2008,NYY:2009-2016",
    "Brett Gardner|OF|3|NYY:2008-2021",
    "Jacoby Ellsbury|OF|3|BOS:2007-2013,NYY:2014-2017",
    "Kevin Youkilis|3B|3|BOS:2004-2012,CWS:2012,NYY:2013|Youk",
    // Mariners
    "Ichiro Suzuki|OF|1|SEA:2001-2012,NYY:2012-2014,MIA:2015-2017,SEA:2018-2019|Ichiro",
    "Felix Hernandez|P|1|SEA:2005-2019|Félix Hernández;King Felix",
    "Nelson Cruz|DH|2|MIL:2005-2006,TEX:2006-2013,BAL:2014,SEA:2015-2018,MIN:2019-2021,TB:2021,WSN:2022,SD:2023|Boomstick",
    // Red Sox
    "David Ortiz|DH|1|MIN:1997-2002,BOS:2003-2016|Big Papi",
    "Manny Ramirez|OF|1|CLE:1993-2000,BOS:2001-2008,LAD:2008-2010,CWS:2010,TB:2011|Manny Ramírez",
    "Pedro Martinez|P|1|LAD:1992-1993,MON:1994-1997,BOS:1998-2004,NYM:2005-2008,PHI:2009|Pedro Martínez",
    "Dustin Pedroia|2B|2|BOS:2006-2019",
    "Mookie Betts|OF|1|BOS:2014-2019,LAD:2020-2025",
    "Jon Lester|P|2|BOS:2006-2014,OAK:2014,CHC:2015-2020,WSN:2021,STL:2021",
    // Cubs
    "Anthony Rizzo|1B|2|SD:2011,CHC:2012-2021,NYY:2021-2023",
    "Kris Bryant|3B|2|CHC:2015-2021,SF:2021,COL:2022-2025",
    "Javier Baez|SS|2|CHC:2014-2021,NYM:2021,DET:2022-2025|Javier Báez;El Mago",
    "Kyle Schwarber|OF|2|CHC:2015-2020,WSN:2021,BOS:2021,PHI:2022-2025",
    "Jason Heyward|OF|3|ATL:2010-2014,STL:2015,CHC:2016-2022,LAD:2023-2024,SD:2024",
    "Yu Darvish|P|2|TEX:2012-2017,LAD:2017,CHC:2018-2020,SD:2021-2025",
    // Dodgers / Angels
    "Clayton Kershaw|P|1|LAD:2008-2025|Kersh",
    "Shohei Ohtani|DH|1|LAA:2018-2023,LAD:2024-2025|Shotime",
    "Mike Trout|OF|1|LAA:2011-2025",
    "Albert Pujols|1B|1|STL:2001-2011,LAA:2012-2021,LAD:2021,STL:2022|The Machine",
    "Freddie Freeman|1B|1|ATL:2010-2021,LAD:2022-2025",
    "Corey Seager|SS|1|LAD:2015-2021,TEX:2022-2025",
    "Trea Turner|SS|2|WSN:2015-2021,LAD:2021-2022,PHI:2023-2025",
    "Zack Greinke|P|1|KC:2004-2010,MIL:2011-2012,LAA:2012,LAD:2013-2015,ARI:2016-2019,HOU:2019-2021,KC:2022-2023",
    // Cardinals / Braves
    "Yadier Molina|C|1|STL:2004-2022|Yadi",
    "Adam Wainwright|P|2|STL:2005-2023",
    "Paul Goldschmidt|1B|1|ARI:2011-2018,STL:2019-2024,NYY:2025|Goldy",
    "Nolan Arenado|3B|1|COL:2013-2020,STL:2021-2025",
    "Ronald Acuna Jr.|OF|1|ATL:2018-2025|Ronald Acuña Jr.",
    "Chipper Jones|3B|1|ATL:1993-2012",
    // Tigers / Astros
    "Max Scherzer|P|1|ARI:2008-2009,DET:2010-2014,WSN:2015-2021,LAD:2021,NYM:2022-2023,TEX:2023-2024,TOR:2025|Mad Max",
    "Justin Verlander|P|1|DET:2005-2017,HOU:2017-2022,NYM:2023,HOU:2023-2024,SF:2025",
    "Miguel Cabrera|1B|1|FLA:2003-2007,DET:2008-2023|Miggy",
    "Jose Altuve|2B|1|HOU:2011-2025|José Altuve",
    "Alex Bregman|3B|2|HOU:2016-2024,BOS:2025",
    "Carlos Correa|SS|2|HOU:2015-2021,MIN:2022-2025,HOU:2025",
    "George Springer|OF|2|HOU:2014-2020,TOR:2021-2025",
    // Giants / Nationals / Phillies
    "Buster Posey|C|1|SF:2009-2021",
    "Madison Bumgarner|P|2|SF:2009-2019,ARI:2020-2023|MadBum",
    "Bryce Harper|OF|1|WSN:2012-2018,PHI:2019-2025",
    // Mets / Padres / Blue Jays
    "Francisco Lindor|SS|1|CLE:2015-2020,NYM:2021-2025|Mr. Smile",
    "Pete Alonso|1B|2|NYM:2019-2025|Polar Bear",
    "Jacob deGrom|P|1|NYM:2014-2022,TEX:2023-2025",
    "Manny Machado|3B|1|BAL:2012-2018,LAD:2018,SD:2019-2025",
    "Fernando Tatis Jr.|SS|2|SD:2019-2025",
    "Vladimir Guerrero Jr.|1B|1|TOR:2019-2025|Vlad Jr.",
    "Bo Bichette|SS|2|TOR:2019-2025",
    "Marcus Semien|2B|2|CWS:2013-2014,OAK:2015-2020,TOR:2021,TEX:2022-2025",
    "Josh Donaldson|3B|2|OAK:2010-2014,TOR:2015-2018,CLE:2018,ATL:2019,MIN:2020-2021,NYY:2022-2023,MIL:2023|Bringer of Rain",
    // Reds / Brewers / Pirates
    "Joey Votto|1B|1|CIN:2007-2023",
    "Brandon Phillips|2B|2|CLE:2002-2005,CIN:2006-2017,ATL:2017,LAA:2017,BOS:2018|Dat Dude",
    "Aroldis Chapman|P|2|CIN:2010-2015,NYY:2016,CHC:2016,NYY:2017-2022,KC:2023,TEX:2023,PIT:2024,BOS:2025|Cuban Missile",
    "Jay Bruce|OF|3|CIN:2008-2016,NYM:2016-2017,CLE:2017,NYM:2018,SEA:2019,PHI:2019-2020,NYY:2021",
    "Christian Yelich|OF|1|MIA:2013-2017,MIL:2018-2025",
    "Andrew McCutchen|OF|2|PIT:2009-2017,SF:2018,NYY:2018,PHI:2019-2021,MIL:2022,PIT:2023-2025|Cutch",
  ];

  root.PG.registerSport({
    id: 'mlb',
    name: 'MLB',
    emoji: '⚾',
    theme: 'baseball', // falls back to the plain arena until js/themes/baseball.js exists
    minTeammates: 6, // small starter dataset
    teams,
    rawPlayers,
    positions: { P: 'Pitcher', C: 'Catcher', '1B': 'First base', '2B': 'Second base', '3B': 'Third base', SS: 'Shortstop', OF: 'Outfield', DH: 'Designated hitter' },
    labels: { start: '▶ PLAY BALL', shoot: 'SWING', wrong: 'STRIKE' },
    speedTiers: [
      { id: 'homerun', name: 'HOME RUN', min: 0.8, color: '#39ff88', lines: ['Going, going, gone!', 'See ya!', 'Upper deck.'] },
      { id: 'double', name: 'DOUBLE', min: 0.55, color: '#3de0ff', lines: ['Into the gap.', 'Stand-up double.'] },
      { id: 'single', name: 'SINGLE', min: 0.25, color: '#ffb320', lines: ['Base knock.', 'Found a hole.'] },
      { id: 'walkoff', name: 'WALK-OFF', min: 0, color: '#ff4d6d', lines: ['Mob scene at home plate!', 'Last-second heroics.'] },
    ],
    missOutcomes: {
      timeout: { name: 'PITCH CLOCK VIOLATION', lines: ['Automatic strike.', 'The clock got you.'] },
      skip: { name: 'CAUGHT LOOKING', lines: ['Strike three, called.', 'Took it right down the middle.'] },
    },
    sounds: {
      'tier:homerun': 'homeRun', 'tier:double': 'double', 'tier:single': 'single', 'tier:walkoff': 'walkOff',
      brick: 'strike', timeout: 'timeout', turnover: 'strike', countdown: 'mittPop', tipOff: 'batCrack',
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
