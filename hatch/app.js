/* Hatch — generates complete TikTok account concepts entirely in the browser. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("hatch." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("hatch." + k, JSON.stringify(v)); } catch (e) {} }
  };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function slug(s) { return String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, ""); }

  // ---------- icon set (24x24 stroke paths) ----------
  var ICONS = {
    bowl: "M3.5 11h17a8.5 8.5 0 0 1-17 0z M9 4.5c0 1.6 1 1.6 1 3 M13 4c0 1.8 1 1.8 1 3.3",
    coffee: "M4 8h13v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8z M17 9h2a2 2 0 0 1 0 4h-2 M7.5 3v2 M11 3v2 M14.5 3v2",
    dumbbell: "M4 9v6 M7 7v10 M7 12h10 M17 7v10 M20 9v6",
    paw: "M12 13c-2.1 0-3.6 1.6-3.6 3S9.9 20 12 20s3.6-.6 3.6-2-1.5-5-3.6-5z M6.6 10.4a1.4 1.5 0 1 0 .01 0 M17.4 10.4a1.4 1.5 0 1 0 .01 0 M9.4 7a1.3 1.4 0 1 0 .01 0 M14.6 7a1.3 1.4 0 1 0 .01 0",
    coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M14.5 8.4A3 2.5 0 0 0 11.8 7C10.3 7 9.3 7.9 9.3 9s1 1.6 2.7 2 2.7.9 2.7 2.1-1.1 2-2.7 2A3 2.6 0 0 1 9.3 15.6 M12 5.5v13",
    chip: "M7 7h10v10H7z M10 3v2.5 M14 3v2.5 M10 18.5V21 M14 18.5V21 M3 10h2.5 M3 14h2.5 M18.5 10H21 M18.5 14H21",
    book: "M5 4.5A1.5 1.5 0 0 1 6.5 3H18v15H6.5A1.5 1.5 0 0 0 5 19.5z M18 18v3H6.5A1.5 1.5 0 0 1 5 19.5",
    shirt: "M8 4 4 7l2 3 2-1.2V20h8V8.8L18 10l2-3-4-3-1.8 1.8a3 3 0 0 1-4.4 0z",
    sparkle: "M12 3c.6 4.2 1.8 5.4 6 6-4.2.6-5.4 1.8-6 6-.6-4.2-1.8-5.4-6-6 4.2-.6 5.4-1.8 6-6z M18.5 4.5c.2 1.4.6 1.8 2 2-1.4.2-1.8.6-2 2-.2-1.4-.6-1.8-2-2 1.4-.2 1.8-.6 2-2z",
    plant: "M12 21v-8 M12 13c0-3.3-2.2-5.5-5.5-5.5C6.5 10.8 8.7 13 12 13z M12 13c0-3.3 2.2-5.5 5.5-5.5C17.5 10.8 15.3 13 12 13z M8 21h8",
    plane: "M3 11.5 21 4l-7.5 18-2.8-7.2z M13.5 10 9.5 15",
    gamepad: "M8 9.5v3 M6.5 11h3 M15 10h.01 M17 12h.01 M6.2 7.5h11.6a3 3 0 0 1 2.9 2.3l1 4.6a2.2 2.2 0 0 1-4 1.6l-1.3-2.1H9.6l-1.3 2.1a2.2 2.2 0 0 1-4-1.6l1-4.6a3 3 0 0 1 2.9-2.3z",
    palette: "M12 3a9 9 0 1 0 1 17.9c1.3.1 2-1 2-2.1 0-1 .6-1.8 1.6-1.8H19a3.5 3.5 0 0 0 3-3.5C22 7 17.5 3 12 3z M8 11h.01 M10 7.5h.01 M14 7.5h.01 M16.5 11h.01",
    mask: "M4.5 5.5c4.5-1.3 10.5-1.3 15 0 0 7-2.5 13-7.5 13s-7.5-6-7.5-13z M9 11h.01 M15 11h.01 M9.5 14.5c1.2 1.1 3.8 1.1 5 0",
    music: "M9 18V6l10-2.2V16 M9 18a2.2 2.2 0 1 1-2.2-2.2A2.2 2.2 0 0 1 9 18z M19 16a2.2 2.2 0 1 1-2.2-2.2A2.2 2.2 0 0 1 19 16z M9 9.5 19 7.3",
    car: "M4.8 13 6.4 8.8A3 3 0 0 1 9.2 7h5.6a3 3 0 0 1 2.8 1.8L19.2 13 M3.5 13h17v4.5h-2.3a2.1 2.1 0 0 1-4.1 0h-4.2a2.1 2.1 0 0 1-4.1 0H3.5z M7 16.5h.01 M17 16.5h.01",
    lotus: "M12 20c-4.4 0-7.6-2.1-7.6-5 2.1 0 3.3.5 4.3 1.6-.1-2.2 1-4.4 3.3-6 2.3 1.6 3.4 3.8 3.3 6 1-1.1 2.2-1.6 4.3-1.6 0 2.9-3.2 5-7.6 5z",
    home: "M4 11 12 4.5 20 11 M6 9.8V20h12V9.8 M10 20v-5h4v5",
    camera: "M4 8h3l1.6-2h6.8L17 8h3v11H4z M12 16.2a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    spark: "M12 3v18 M3 12h18 M6 6l12 12 M18 6 6 18"
  };

  // ---------- content format templates (filled with each niche) ----------
  var FORMATS = [
    ["POV: you just found the {topic} that actually works", "Trend"],
    ["3 mistakes beginners make with {sub}", "List"],
    ["Things I wish I knew before starting {sub}", "Story"],
    ["Rating {topic} so you don't have to", "Ranking"],
    ["Replying to “how do I even start {sub}?”", "Q&A"],
    ["{topic}: what I expected vs what actually happened", "Trend"],
    ["Save this before you try {topic}", "Value"],
    ["The {sub} starter pack nobody tells you about", "List"]
  ];

  // ---------- niches ----------
  var N = [
    { id: "lazydinner", name: "Lazy 10-minute dinners", cat: "Food", icon: "bowl", pal: ["#ff7a3d", "#e01247"], faceless: true, vibes: ["cozy", "aesthetic"],
      sub: "fast cooking", audience: "people who hate cooking",
      handles: ["lazydinner", "tenminmeals", "nofussfood", "quickbite"],
      names: ["Lazy Dinners", "10-Min Meals", "No-Fuss Kitchen"],
      bio: "🍳 dinner in 10 min, zero skills\nnothing fancy, nothing wasted\n🔽 free lazy meal plan",
      pillars: ["One-pan meals", "Pantry rescues", "5-ingredient recipes"],
      topics: ["air-fryer dinners", "one-pan pasta", "instant-ramen upgrades", "egg hacks"],
      hooks: ["Dinner in the time it takes to pick a show", "4 ingredients, one pan, zero cleanup", "What I eat when I have NO energy", "Air-fryer dinner that feels like cheating", "Turning sad instant noodles into a real meal", "Stop ordering takeout — make this in 8 minutes"],
      cadence: "1/day, posted around dinnertime", tip: "Shoot top-down, hands only. Text hook on frame 1.",
      angle: "Hungry-and-tired is a daily feeling, so people come back nightly. Faceless + top-down keeps filming fast." },

    { id: "homecoffee", name: "Aesthetic home coffee", cat: "Food", icon: "coffee", pal: ["#c9a27e", "#6f4a2e"], faceless: true, vibes: ["aesthetic", "cozy"],
      sub: "home coffee", audience: "home baristas",
      handles: ["slowpour", "homecafe", "beforethefirstsip", "quietbrew"],
      names: ["Slow Pour", "The Home Café", "Quiet Brew"],
      bio: "☕ café drinks, your kitchen\nno €900 machine required\nrecipes 🔽",
      pillars: ["Iced drink recipes", "Latte art attempts", "Gear on a budget"],
      topics: ["iced lattes", "cheap espresso gear", "syrups from scratch", "cold foam"],
      hooks: ["The 60-second iced latte that beats the €6 one", "Brown-sugar shaken espresso at home", "Cold foam without a machine", "Making cafe syrups for basically nothing", "Morning reset: pour-over ASMR", "Rating my coffee gear so you buy the right one"],
      cadence: "5–7/week, mornings", tip: "Natural window light + glass cups. Let the pour be the moment.",
      angle: "Calm, repeatable, infinitely re-shootable. Morning routine content gets saved and rewatched." },

    { id: "homeworkout", name: "Beginner home workouts", cat: "Fitness", icon: "dumbbell", pal: ["#2bd96b", "#0a8f52"], faceless: true, vibes: ["high-energy", "educational"],
      sub: "home workouts", audience: "total beginners",
      handles: ["startsmallfit", "nogymneeded", "day1fitness", "tinyreps"],
      names: ["Start Small Fit", "No-Gym Needed", "Day 1 Fitness"],
      bio: "💪 workouts for people starting from zero\nno gym, no equipment, no shame\nfollow for the 30-day reset",
      pillars: ["Follow-along routines", "Form fixes", "Realistic progress"],
      topics: ["bodyweight circuits", "beginner abs", "walking workouts", "rest-day stretches"],
      hooks: ["Do this 5-minute routine every morning for a week", "If you can't do a pushup yet, start here", "No equipment, no jumping, apartment-safe", "The only 3 moves a beginner actually needs", "Follow along: 10 minutes, full body", "What week 1 vs week 4 actually looks like"],
      cadence: "1/day, follow-alongs mid-week", tip: "Film the move full-body from the side; loop a 15s clip with a counter.",
      angle: "Beginners want to be led, not lectured. Follow-along saves rack up fast and feed reruns." },

    { id: "deskmobility", name: "Desk-worker mobility", cat: "Fitness", icon: "lotus", pal: ["#2bb3c9", "#1a5f8f"], faceless: true, vibes: ["educational", "cozy"],
      sub: "desk mobility", audience: "9-to-5 desk workers",
      handles: ["unstiffen", "deskreset", "fixyourposture", "5pmstretch"],
      names: ["Unstiffen", "Desk Reset", "The 5pm Stretch"],
      bio: "🧍 fixing the office body\nneck, back, hips — 1 min at a time\ndo these at your desk 🔽",
      pillars: ["Posture fixes", "Pain-relief stretches", "Desk-friendly moves"],
      topics: ["neck tension", "tight hips", "wrist pain", "lower-back relief"],
      hooks: ["Do this if your neck hurts by 3pm", "The 60-second fix for tight hips from sitting", "Stretch you can do without leaving your chair", "Why your lower back hurts (and the 2 moves that help)", "Reset your posture in one breath", "Stop cracking your neck — do this instead"],
      cadence: "1/day, late afternoon", tip: "Show the move, then the 'why' in a sentence. Captions on — muted autoplay.",
      angle: "Office pain is universal and the fixes are short. Great for saves and 'send to a coworker' shares." },

    { id: "grumpypet", name: "Grumpy pet narrations", cat: "Pets", icon: "paw", pal: ["#a46bff", "#5a2fb0"], faceless: true, vibes: ["funny", "cozy"],
      sub: "pet content", audience: "pet owners who love chaos",
      handles: ["himajesty", "thegrumpone", "petswithopinions", "fluffygremlin"],
      names: ["His Majesty", "The Grump", "Pets With Opinions"],
      bio: "😾 narrating my pet's inner monologue\nspoiler: it's rude\nnew episodes daily",
      pillars: ["Narrated clips", "Pet 'reviews'", "Daily drama"],
      topics: ["judgy cat looks", "dog vs vacuum", "the 3am zoomies", "treat negotiations"],
      hooks: ["Narrating my cat's honest review of me", "POV: you are the human who ran out of treats", "He has opinions about the new couch", "A day in the life, as told by a furious tabby", "Translating the 3am screaming", "She rated her birthday dinner 2 stars"],
      cadence: "1/day, evenings", tip: "Film candid clips all week; voiceover the funniest 10 seconds.",
      angle: "Character + running bit = a reason to follow, not just watch. Your pet is the IP." },

    { id: "dogtrain", name: "30-second dog training", cat: "Pets", icon: "paw", pal: ["#3d7aff", "#1b47b0"], faceless: true, vibes: ["educational"],
      sub: "dog training", audience: "new dog owners",
      handles: ["30sectrainer", "goodboyschool", "leashedup", "pupfixes"],
      names: ["30-Sec Trainer", "Good Boy School", "Pup Fixes"],
      bio: "🐶 one fix, 30 seconds\nforce-free, beginner-friendly\nthe puppy starter series 🔽",
      pillars: ["Single-skill demos", "Problem fixes", "Myth-busting"],
      topics: ["loose-leash walking", "stopping jumping", "recall", "crate calm"],
      hooks: ["Fix leash pulling in one walk", "Your dog jumps because of this one mistake", "Teach 'come' so it actually works outside", "Stop the barking at the door in 30 seconds", "The treat-timing trick trainers don't explain", "Do NOT do this when your puppy bites"],
      cadence: "1/day, consistent slot", tip: "One skill per video. Show the dog doing it, not just you talking.",
      angle: "New owners binge-search problems. Each fix is a searchable, evergreen answer." },

    { id: "savemoney", name: "Paycheck-to-savings", cat: "Finance", icon: "coin", pal: ["#2bd98f", "#0a7a52"], faceless: true, vibes: ["educational"],
      sub: "saving money", audience: "people living paycheck to paycheck",
      handles: ["paydayplan", "quietmoney", "savethe9to5", "brokenofmore"],
      names: ["Payday Plan", "Quiet Money", "Broke No More"],
      bio: "💸 money tips for normal incomes\nno crypto, no 'just budget better'\nthe no-spend challenge 🔽",
      pillars: ["Realistic budgeting", "No-spend challenges", "Bill-cutting"],
      topics: ["grocery budgets", "canceling subscriptions", "sinking funds", "no-spend weekends"],
      hooks: ["How I'd save €1,000 on a small salary", "The subscription audit that found me €60/month", "Cash-stuffing for people who think it's cringe", "What a no-spend week actually looks like", "Stop budgeting like this — do the 3-account method", "The bill you can lower with one phone call"],
      cadence: "4–5/week", tip: "Numbers on screen, calm voice. Receipts build trust — show real amounts.",
      angle: "Concrete money wins get saved and sent to friends. Series (no-spend) pulls followers." },

    { id: "sidehustle", name: "Side-hustle teardowns", cat: "Finance", icon: "coin", pal: ["#6b7bff", "#2f3bb0"], faceless: true, vibes: ["educational", "high-energy"],
      sub: "side hustles", audience: "people who want extra income",
      handles: ["hustleteardown", "theextra500", "sideincomelab", "proofnotpromises"],
      names: ["Hustle Teardown", "The Extra €500", "Side Income Lab"],
      bio: "🔍 breaking down side hustles honestly\nreal numbers, real time cost\nno dropshipping gurus here",
      pillars: ["Honest breakdowns", "Time vs pay", "Getting the first client"],
      topics: ["freelance writing", "reselling", "print-on-demand", "local services"],
      hooks: ["I tried reselling for 30 days — real numbers", "Side hustles ranked by €-per-hour", "The 'hustle' that's actually a scam", "How to get your first client this week", "What €0-to-€500 really takes", "Stop buying courses — start with this free thing"],
      cadence: "3–4/week", tip: "Lead with the number, pay it off at the end. Honesty > hype keeps comments positive.",
      angle: "Money + 'is this legit?' curiosity drives watch time. Receipts = authority = follows." },

    { id: "aitools", name: "AI tools in 30 seconds", cat: "Tech", icon: "chip", pal: ["#25f4ee", "#1b5f9e"], faceless: true, vibes: ["educational", "high-energy"],
      sub: "AI tools", audience: "curious non-techies",
      handles: ["30sectools", "ailatelynews", "robotdidit", "pressbuttontool"],
      names: ["30-Sec Tools", "AI Lately", "Robot Did It"],
      bio: "🤖 one AI tool, 30 seconds\nfor people who aren't techy\nsaved by 100k+ 🔽",
      pillars: ["Tool demos", "Real use-cases", "Free vs paid"],
      topics: ["resume helpers", "photo cleanup tools", "note takers", "study helpers"],
      hooks: ["This free AI tool cleans up any photo in seconds", "Paste your notes, get a study guide", "The AI tool that writes your emails for you", "Turn a voice memo into a to-do list", "5 free tools that feel illegal to know", "Stop paying for this — here's the free version"],
      cadence: "1/day — the space moves fast", tip: "Screen-record the tool doing the thing. Show the result in the first 2 seconds.",
      angle: "Tool demos are the most-saved content on TikTok. Riding a fast topic = steady new reach." },

    { id: "cozygames", name: "Cozy game nights", cat: "Gaming", icon: "gamepad", pal: ["#ff6fae", "#7a2f9e"], faceless: true, vibes: ["cozy"],
      sub: "cozy games", audience: "chill gamers",
      handles: ["cozyplaylog", "softsavefile", "oneverandgamer", "lanterngames"],
      names: ["Cozy Play Log", "Soft Save File", "Lantern Games"],
      bio: "🍃 cozy games, soft vibes\nreviews, finds, and wind-down playthroughs\nwishlist in bio",
      pillars: ["Hidden-gem finds", "Honest mini-reviews", "Relaxing playthroughs"],
      topics: ["farming sims", "deck-builders", "decorating games", "short indies"],
      hooks: ["The cozy game that got me through a rough month", "3 underrated games under €10", "Games that feel like a warm blanket", "If you liked Stardew, play this next", "Rating cozy games by how much they relax me", "A quiet hour of decorating — no commentary"],
      cadence: "4–5/week, evenings", tip: "Capture gameplay, add a soft voiceover. Let a calm 20s clip breathe.",
      angle: "'What do I play next' is a bottomless question. Taste + vibe = a reason to follow you." },

    { id: "thriftflip", name: "Thrift flips & styling", cat: "Fashion", icon: "shirt", pal: ["#e8b53d", "#9e5f1b"], faceless: true, vibes: ["aesthetic"],
      sub: "thrifting", audience: "budget-conscious fashion lovers",
      handles: ["thriftthenfix", "secondhandfits", "bagithome", "rackrunner"],
      names: ["Thrift Then Fix", "Secondhand Fits", "Rack Runner"],
      bio: "👚 thrifted, flipped, styled\n€4 finds → real outfits\nno sewing machine? me neither",
      pillars: ["Thrift hauls", "No-sew flips", "Styling one piece"],
      topics: ["denim finds", "oversized shirts", "no-sew fixes", "color coordinating"],
      hooks: ["€4 thrift find → outfit I'd actually wear", "No-sew ways to fix a too-big shirt", "Thrift haul: what I kept vs donated back", "Styling one blazer 3 completely different ways", "Green flags to spot in a thrift rack", "The fabric tags that mean 'buy it now'"],
      cadence: "4/week", tip: "Hands + flat-lay works faceless; add a quick mirror fit if you want a face.",
      angle: "Transformations are made for TikTok — before/after is a built-in hook and rewatch loop." },

    { id: "quickmakeup", name: "2-minute makeup", cat: "Beauty", icon: "sparkle", pal: ["#ff6f9c", "#b02f6a"], faceless: false, vibes: ["aesthetic"],
      sub: "quick makeup", audience: "busy people who are not makeup experts",
      handles: ["twominface", "latebutcute", "fiveminglam", "snoozebuttonbeauty"],
      names: ["Two-Min Face", "Late But Cute", "Snooze-Button Beauty"],
      bio: "💄 makeup for people running late\n5 products, 2 minutes, done\nproduct list 🔽",
      pillars: ["Speed routines", "Drugstore dupes", "One-product looks"],
      topics: ["everyday looks", "drugstore dupes", "blush placement", "no-mirror tricks"],
      hooks: ["Full face in the time it takes coffee to brew", "5 products, that's the whole routine", "The €6 dupe for the €40 one", "Doing my makeup in the car (don't tell)", "One blush, three totally different looks", "The step everyone skips that changes everything"],
      cadence: "5/week, mornings", tip: "Close-up, good light, real-time so it feels achievable.",
      angle: "'Fast + cheap' beats aspirational for follows — viewers see themselves doing it tomorrow." },

    { id: "rentaldiy", name: "Rental-friendly DIY", cat: "Home", icon: "home", pal: ["#8fbf6b", "#4a7a2f"], faceless: true, vibes: ["aesthetic", "educational"],
      sub: "rental DIY", audience: "renters who can't drill holes",
      handles: ["rentfriendly", "nodrillhome", "depositsafe", "fixitrenting"],
      names: ["Rent Friendly", "No-Drill Home", "Deposit Safe"],
      bio: "🏠 upgrades you can take with you\nnothing permanent, deposit safe\nsources 🔽",
      pillars: ["Damage-free upgrades", "Before/after rooms", "Cheap swaps"],
      topics: ["peel-and-stick projects", "renter lighting", "no-drill shelving", "kitchen refreshes"],
      hooks: ["Renter upgrade that takes zero tools", "Covering ugly rental floors (deposit-safe)", "No-drill ways to hang basically anything", "€30 kitchen glow-up, fully reversible", "The peel-and-stick that actually comes off clean", "Before/after: same rental, no permission needed"],
      cadence: "3–4/week", tip: "Before/after bookends every video. Time-lapse the messy middle.",
      angle: "Huge, underserved audience (renters) + satisfying transformations = strong saves and shares." },

    { id: "plantrescue", name: "Plant rescue & care", cat: "Home", icon: "plant", pal: ["#3fbf7a", "#1f7a4a"], faceless: true, vibes: ["cozy", "educational"],
      sub: "houseplants", audience: "people who keep killing plants",
      handles: ["plantemergency", "notdeadyet", "leaflog", "repotdiaries"],
      names: ["Plant Emergency", "Not Dead Yet", "Leaf Log"],
      bio: "🌿 reviving the plant you're sure is dead\nbeginner-proof, no jargon\nthe revive series 🔽",
      pillars: ["Revival stories", "Beginner care", "Plant diagnosis"],
      topics: ["overwatering", "repotting", "yellow leaves", "low-light plants"],
      hooks: ["Your plant isn't dead — do this first", "Why the leaves are yellow (it's usually this)", "Repotting a plant that's root-bound", "The only 3 plants a beginner should buy", "Overwatering looks exactly like underwatering — here's the tell", "30-day revival: from crispy to thriving"],
      cadence: "3–4/week", tip: "Diagnosis format: symptom → cause → fix. Progress shots make a series.",
      angle: "'Is my plant dying' is searched endlessly. Rescues are emotional and very shareable." },

    { id: "budgettravel", name: "Budget city guides", cat: "Travel", icon: "plane", pal: ["#3db5ff", "#1b5f9e"], faceless: true, vibes: ["aesthetic", "educational"],
      sub: "budget travel", audience: "people planning a cheap trip",
      handles: ["cheapcityguide", "48hoursunder", "freethingsto", "mapitcheap"],
      names: ["Cheap City Guide", "48 Hours Under", "Map It Cheap"],
      bio: "✈️ cities on a tiny budget\nfree things, cheap eats, no tourist traps\nsaving these for later? 🔽",
      pillars: ["Free things to do", "Cheap eats", "48-hour itineraries"],
      topics: ["free viewpoints", "street food", "day-trip spots", "transit hacks"],
      hooks: ["48 hours in this city for under €100", "Free things locals actually do here", "The €3 meal you have to try", "Skip the paid tour — do this instead", "Tourist trap vs the street one block over", "How to do this expensive city for cheap"],
      cadence: "3–4/week", tip: "B-roll + text overlays carry it faceless. One city = a saveable playlist.",
      angle: "Travel content is the most-saved category. 'For later' saves train the algorithm fast." },

    { id: "procreate", name: "Procreate tutorials", cat: "Art", icon: "palette", pal: ["#b06bff", "#5a2fb0"], faceless: true, vibes: ["aesthetic", "educational"],
      sub: "digital art",  audience: "beginner iPad artists",
      handles: ["tapandbrush", "procreatebasics", "onelayerart", "ipadsketches"],
      names: ["Tap & Brush", "Procreate Basics", "One-Layer Art"],
      bio: "🎨 Procreate for total beginners\none skill per video, no art degree\nfree brushes 🔽",
      pillars: ["Single-skill tutorials", "Brush settings", "Beginner projects"],
      topics: ["blending", "lineart", "shading", "custom brushes"],
      hooks: ["The blending trick that makes art look pro", "Stop using this brush for lineart", "Shade anything with one gesture", "Make a custom brush in 30 seconds", "Draw this in 5 steps even if you 'can't draw'", "The settings every beginner gets wrong"],
      cadence: "4/week", tip: "Screen-record the canvas; speed up the boring parts, slow the key move.",
      angle: "Tutorials are endlessly saved and the niche is specific enough to own quickly." },

    { id: "corphumor", name: "Corporate humor skits", cat: "Comedy", icon: "mask", pal: ["#f0a63d", "#8f5a1b"], faceless: false, vibes: ["funny"],
      sub: "work humor", audience: "office workers who need to laugh",
      handles: ["replyallreply", "quietquitter", "slackscreams", "ootothedayfire"],
      names: ["Reply All, Reply", "Quiet Quitter", "Out of Office"],
      bio: "💼 skits about the job we all hate a little\nPOVs, meetings that could've been emails\nnew bit daily",
      pillars: ["Meeting POVs", "Email translations", "Coworker archetypes"],
      topics: ["pointless meetings", "the reply-all chaos", "PTO guilt", "the one coworker"],
      hooks: ["POV: the meeting that could've been an email", "Translating what your boss's email really means", "Every office has this one coworker", "When they say 'quick sync' at 4:55pm", "Me pretending to work while the loading bar loads", "Asking for PTO like I'm requesting bail"],
      cadence: "1/day", tip: "Relatability > production. One take, one costume change (a lanyard does it).",
      angle: "Work frustration is universal; comments become a community. Characters bring people back." },

    { id: "weirdhistory", name: "Weird history facts", cat: "Education", icon: "book", pal: ["#c9913d", "#6f4a1b"], faceless: true, vibes: ["educational"],
      sub: "history facts", audience: "curious people who hated history class",
      handles: ["wrongtimeline", "footnotefacts", "historydidnot", "thenweirder"],
      names: ["Wrong Timeline", "Footnote Facts", "History Did WHAT"],
      bio: "📜 the history they skipped in class\nweird, true, 60 seconds\nsources in comments",
      pillars: ["One weird fact", "Myth vs truth", "Then vs now"],
      topics: ["bizarre laws", "strange inventions", "everyday origins", "unsolved mysteries"],
      hooks: ["This was legal and it should not have been", "The everyday thing with a disturbing origin", "History's pettiest feud", "You've been told this wrong your whole life", "The invention that failed spectacularly", "This happened and nobody talks about it"],
      cadence: "1/day", tip: "Strong first line, images/maps as b-roll, cite sources in the pin to build trust.",
      angle: "'Wait, really?' is the most commentable reaction. Facts are quick to produce, faceless, evergreen." },

    { id: "lofiprod", name: "Lo-fi music production", cat: "Music", icon: "music", pal: ["#6b7bff", "#b06bff"], faceless: true, vibes: ["cozy", "educational"],
      sub: "making beats", audience: "bedroom producers",
      handles: ["dustyloops", "madeinmyroom", "lofirecipe", "tapehissbeats"],
      names: ["Dusty Loops", "Made In My Room", "Lo-Fi Recipe"],
      bio: "🎹 making lo-fi from nothing\nfree samples, cheap gear, cozy vibes\npacks 🔽",
      pillars: ["Beat breakdowns", "Free sample finds", "Mixing tricks"],
      topics: ["drum swing", "vinyl crackle", "chord loops", "tape warmth"],
      hooks: ["Turning a 5-second sample into a whole beat", "The one knob that makes it sound 'lo-fi'", "Free drums that sound expensive", "How to get that dusty tape feel", "Chords that instantly sound nostalgic", "Making a beat with only free tools"],
      cadence: "4/week", tip: "Screen-record the DAW + show the hands on the pads. Let the loop play.",
      angle: "Producers rewatch to learn and come for the beats. Sample packs convert followers later." },

    { id: "detailasmr", name: "Car detailing ASMR", cat: "Cars", icon: "car", pal: ["#3d7aff", "#141a2e"], faceless: true, vibes: ["aesthetic", "cozy"],
      sub: "car detailing", audience: "satisfying-content lovers & car owners",
      handles: ["foamandfix", "satisfyingdetail", "theresetwash", "grimetoshine"],
      names: ["Foam & Fix", "The Reset Wash", "Grime to Shine"],
      bio: "🧽 the most satisfying car resets\nASMR + the products I use\nnastiest one yet 🔽",
      pillars: ["Dirty-to-clean resets", "Product tests", "Pro techniques"],
      topics: ["carpet extraction", "leather cleaning", "the foam cannon", "headlight restore"],
      hooks: ["The dirtiest car interior I've ever reset", "ASMR: pulling years of grime out of one seat", "Restoring foggy headlights in real time", "Products that are worth it vs hype", "This one step makes the whole car look new", "Satisfying: watching this stain disappear"],
      cadence: "3–4/week", tip: "Close mic for the ASMR, bookend with the worst before + gleaming after.",
      angle: "Satisfying resets are rewatched to completion — exactly what the algorithm rewards." }
  ];

  // ---------- idea agents ----------
  var AGENTS = [
    { name: "Trendspotter", spec: "chases what's blowing up", vibes: ["high-energy", "funny"] },
    { name: "Niche Nerd", spec: "finds teachable angles", vibes: ["educational"] },
    { name: "The Aesthete", spec: "builds for the save", vibes: ["aesthetic", "cozy"] },
    { name: "Faceless Co.", spec: "no camera required", vibes: [], facelessOnly: true },
    { name: "The Contrarian", spec: "picks the lane others skip", vibes: [], rare: true }
  ];

  var PALETTES = [["#ff7a3d", "#e01247"], ["#fe2c55", "#7a1030"], ["#25f4ee", "#1b5f9e"], ["#2bd98f", "#0a7a52"],
    ["#6b7bff", "#2f3bb0"], ["#b06bff", "#5a2fb0"], ["#ff6fae", "#7a2f9e"], ["#f0a63d", "#8f5a1b"],
    ["#3fbf7a", "#1f7a4a"], ["#3db5ff", "#1b5f9e"], ["#e8b53d", "#9e5f1b"], ["#2bb3c9", "#1a5f8f"]];
  var STYLES = ["glyph", "badge", "mono"];

  // ---------- profile picture (SVG) ----------
  function initials(name) {
    var w = String(name).replace(/[^A-Za-z0-9 ]/g, "").trim().split(/\s+/);
    return (w.length > 1 ? (w[0][0] + w[1][0]) : w[0].slice(0, 2)).toUpperCase();
  }
  function pfpSvg(p, size) {
    var s = size, c1 = p.pal[0], c2 = p.pal[1], r = s / 2, gid = "g" + p.seed, hid = "h" + p.seed;
    var defs = '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient>' +
      '<radialGradient id="' + hid + '" cx="0.3" cy="0.25" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity="0.35"/><stop offset="0.6" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>';
    var out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + s + ' ' + s + '" width="' + s + '" height="' + s + '">' + defs;

    if (p.style === "badge") {
      out += '<circle cx="' + r + '" cy="' + r + '" r="' + r + '" fill="url(#' + gid + ')"/>';
      out += '<circle cx="' + r + '" cy="' + r + '" r="' + (r * 0.99) + '" fill="url(#' + hid + ')"/>';
      var ir = r * 0.68;
      out += '<circle cx="' + r + '" cy="' + r + '" r="' + ir + '" fill="#fff"/>';
      var sc = (ir * 2 * 0.62) / 24, off = r - (12 * sc);
      out += '<g transform="translate(' + off + ' ' + off + ') scale(' + sc + ')" fill="none" stroke="' + c2 + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + ICONS[p.icon] + '"/></g>';
    } else if (p.style === "mono") {
      out += '<circle cx="' + r + '" cy="' + r + '" r="' + r + '" fill="url(#' + gid + ')"/>';
      out += '<circle cx="' + r + '" cy="' + r + '" r="' + r + '" fill="url(#' + hid + ')"/>';
      out += '<text x="50%" y="50%" dy="0.02em" text-anchor="middle" dominant-baseline="central" fill="#fff" ' +
        'font-family="Space Grotesk, Inter, sans-serif" font-weight="700" font-size="' + (s * 0.4) + '">' + esc(p.initials) + '</text>';
    } else {
      out += '<circle cx="' + r + '" cy="' + r + '" r="' + r + '" fill="url(#' + gid + ')"/>';
      out += '<circle cx="' + r + '" cy="' + r + '" r="' + r + '" fill="url(#' + hid + ')"/>';
      var sc2 = (s * 0.46) / 24, o2 = r - (12 * sc2), sw = 1.7 * (24 / (s * 0.46)) * (s * 0.46) / 24 * 1.6;
      out += '<g transform="translate(' + o2 + ' ' + o2 + ') scale(' + sc2 + ')" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' + ICONS[p.icon] + '"/></g>';
    }
    return out + "</svg>";
  }
  function exportPng(concept) {
    var svg = pfpSvg(concept.pfp, 720);
    var img = new Image();
    img.onload = function () {
      var cv = document.createElement("canvas"); cv.width = 720; cv.height = 720;
      cv.getContext("2d").drawImage(img, 0, 0, 720, 720);
      try {
        var a = document.createElement("a");
        a.href = cv.toDataURL("image/png"); a.download = "hatch-" + slug(concept.displayName) + "-pfp.png";
        document.body.appendChild(a); a.click(); a.remove();
        toast("Profile picture saved");
      } catch (e) { toast("Couldn't export — screenshot the avatar instead"); }
    };
    img.onerror = function () { toast("Couldn't render image"); };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  // ---------- handle + concept building ----------
  function buildHandles(niche) {
    var out = [], suf = [".daily", ".diary", "hq", ".studio", ".club", ".tv"], pre = ["the", "your", "hey.", "its."];
    var stems = shuffle(niche.handles);
    stems.forEach(function (st) {
      var mode = Math.random();
      var h = st;
      if (mode < 0.34) h = st + pick(suf);
      else if (mode < 0.6) h = pick(pre) + st;
      else if (mode < 0.78) h = st + (Math.floor(Math.random() * 89) + 10);
      if (out.indexOf(h) < 0) out.push(h);
    });
    while (out.length < 4) { var h2 = pick(niche.handles) + pick(suf); if (out.indexOf(h2) < 0) out.push(h2); }
    return out.slice(0, 4);
  }
  function buildPosts(niche) {
    var filled = shuffle(FORMATS).slice(0, 3).map(function (f) {
      return { text: f[0].replace("{sub}", niche.sub).replace("{topic}", pick(niche.topics)), tag: f[1] };
    });
    var hooks = niche.hooks.map(function (h) { return { text: h, tag: "Hook" }; });
    return shuffle(hooks.concat(filled)).slice(0, 9);
  }
  function buildConcept(niche, agent) {
    return {
      nicheId: niche.id, cat: niche.cat, faceless: niche.faceless,
      agent: agent ? agent.name : "", agentSpec: agent ? agent.spec : "",
      displayName: pick(niche.names),
      handles: buildHandles(niche),
      bio: niche.bio,
      pillars: niche.pillars,
      posts: buildPosts(niche),
      cadence: niche.cadence, tip: niche.tip, angle: niche.angle,
      pfp: { pal: niche.pal.slice(), icon: niche.icon, style: STYLES[0], initials: initials(pick(niche.names)), seed: Math.floor(Math.random() * 1e6) }
    };
  }

  // ---------- selection honoring filters + agent bias ----------
  function candidates() {
    var cat = $("#catSel").value, vibe = $("#vibeSel").value, faceless = $("#facelessChk").checked;
    return N.filter(function (n) {
      if (cat && n.cat !== cat) return false;
      if (vibe && n.vibes.indexOf(vibe) < 0) return false;
      if (faceless && !n.faceless) return false;
      return true;
    });
  }
  function weightedPick(list, agent) {
    var scored = list.map(function (n) {
      var w = 1;
      if (agent) {
        if (agent.facelessOnly && !n.faceless) return { n: n, w: 0.001 };
        agent.vibes.forEach(function (v) { if (n.vibes.indexOf(v) >= 0) w += 3; });
        if (agent.rare) w += Math.random() * 3; // contrarian adds noise so odd picks surface
      }
      return { n: n, w: w };
    });
    var total = scored.reduce(function (a, b) { return a + b.w; }, 0), roll = Math.random() * total;
    for (var i = 0; i < scored.length; i++) { roll -= scored[i].w; if (roll <= 0) return scored[i].n; }
    return scored[scored.length - 1].n;
  }
  function generate(n) {
    var pool = candidates();
    if (!pool.length) return [];
    var agents = shuffle(AGENTS);
    // Faceless-only global filter makes "Faceless Co." redundant; drop it so angles stay varied.
    if ($("#facelessChk").checked) agents = agents.filter(function (a) { return !a.facelessOnly; });
    var out = [], usedNiche = {}, usedName = {}, available = pool.slice();
    for (var i = 0; i < n; i++) {
      var agent = agents[i % agents.length];
      var fromPool = available.length ? available : pool; // reuse niches only once the pool is exhausted
      var niche = weightedPick(fromPool, agent);
      if (available.length) available = available.filter(function (x) { return x.id !== niche.id; });
      var c = buildConcept(niche, agent);
      var guard = 0;
      while (usedName[c.displayName] && guard++ < 6) c.displayName = pick(N.filter(function (x) { return x.id === niche.id; })[0].names);
      usedName[c.displayName] = 1; usedNiche[niche.id] = 1;
      out.push(c);
    }
    return out;
  }

  // ---------- rendering ----------
  function conceptCard(c, opts) {
    opts = opts || {};
    var saved = isSaved(c), faceBadge = c.faceless ? '<span class="chip faceless">Faceless-friendly</span>' : '<span class="chip">Needs you on camera</span>';
    var agentLine = c.agent ? '<div class="agent-line">Found by ' + esc(c.agent) + ' <span class="spec">· ' + esc(c.agentSpec) + '</span></div>' : "";
    var handles = c.handles.map(function (h) { return '<button class="handle" data-copy="@' + esc(h) + '">@<b>' + esc(h) + "</b></button>"; }).join("");
    var pillars = c.pillars.map(function (p) { return '<span class="chip">' + esc(p) + "</span>"; }).join("");
    var posts = c.posts.map(function (p, i) {
      return '<li><span class="n">' + (i + 1) + '</span><span>' + esc(p.text) + '</span><span class="tag">' + esc(p.tag) + "</span></li>";
    }).join("");
    return '<article class="card" data-id="' + c.pfp.seed + '">' +
      '<div class="card-top">' +
        '<div class="pfp" title="Tap to restyle" data-act="restyle">' + pfpSvg(c.pfp, 72) + "</div>" +
        '<div class="ct-main">' + agentLine +
          '<div class="dname">' + esc(c.displayName) + "</div>" +
          '<div class="chips"><span class="chip cat">' + esc(c.cat) + "</span>" + faceBadge + "</div>" +
        "</div>" +
      "</div>" +
      '<div class="pfp-tools">' +
        '<button class="mini" data-act="restyle"><svg viewBox="0 0 24 24"><path d="M4 7h11M4 7l3-3M4 7l3 3M20 17H9M20 17l-3-3M20 17l-3 3"/></svg>Restyle</button>' +
        '<button class="mini" data-act="recolor"><svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 1 18c1 0 1.5-.8 1.5-1.6 0-.8.6-1.4 1.4-1.4H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/></svg>Recolor</button>' +
        '<button class="mini" data-act="dlpfp"><svg viewBox="0 0 24 24"><path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14"/></svg>Download</button>' +
      "</div>" +
      '<div class="sect"><h4>Username ideas <span class="copy" data-act="copyhandles">copy all</span></h4><div class="handles">' + handles + "</div></div>" +
      '<div class="sect"><h4>Bio <span class="copy" data-act="copybio">copy</span></h4><div class="bio" data-copy="' + esc(c.bio) + '">' + esc(c.bio) + "</div></div>" +
      '<div class="sect"><h4>Content pillars</h4><div class="pillars">' + pillars + "</div></div>" +
      '<div class="sect"><h4>First 9 videos <span class="copy" data-act="copyposts">copy list</span></h4><ol class="posts">' + posts + "</ol></div>" +
      '<div class="sect"><h4>Why it works</h4><p class="angle">' + esc(c.angle) + "</p>" +
        '<p class="meta" style="margin-top:8px"><span>🗓️ <b>Post:</b> ' + esc(c.cadence) + "</span></p>" +
        '<p class="angle" style="margin-top:4px">🎥 <b>Format:</b> ' + esc(c.tip) + "</p></div>" +
      '<div class="card-foot">' +
        '<button class="btn sm save' + (saved ? " on" : "") + '" data-act="save"><svg class="i" viewBox="0 0 24 24"><path d="M12 20s-7-4.5-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.5-7 9-7 9z"/></svg>' + (saved ? "Saved" : "Save") + "</button>" +
        (opts.saved
          ? '<button class="btn sm" data-act="remove">Remove</button>'
          : '<button class="btn sm" data-act="reroll"><svg class="i" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/></svg>New take</button>') +
      "</div></article>";
  }

  // ---------- saved store ----------
  function savedList() { return store.get("saved", []); }
  function isSaved(c) { return savedList().some(function (x) { return x.nicheId === c.nicheId && x.displayName === c.displayName; }); }
  function toggleSave(c) {
    var list = savedList(), i = list.findIndex(function (x) { return x.nicheId === c.nicheId && x.displayName === c.displayName; });
    if (i >= 0) list.splice(i, 1); else list.unshift(c);
    store.set("saved", list); updateSavedCount();
    return i < 0;
  }
  function updateSavedCount() {
    var n = savedList().length, el = $("#savedCount");
    el.textContent = n; el.hidden = !n;
  }

  // ---------- view state ----------
  var view = "gen", current = [];
  function renderGen(concepts) {
    current = concepts;
    var r = $("#results");
    if (!concepts.length) { r.innerHTML = emptyState("No niches match those filters.", "Try clearing the vibe or category."); $("#loadMoreWrap").hidden = true; return; }
    r.innerHTML = concepts.map(function (c) { return conceptCard(c); }).join("");
    $("#loadMoreWrap").hidden = false;
  }
  function renderSaved() {
    var list = savedList(), r = $("#results");
    $("#loadMoreWrap").hidden = true;
    if (!list.length) { r.innerHTML = emptyState("No saved ideas yet.", "Tap ♡ Save on any concept to keep it here."); return; }
    r.innerHTML = list.map(function (c) { return conceptCard(c, { saved: true }); }).join("");
  }
  function emptyState(h, p) {
    return '<div class="empty"><svg viewBox="0 0 24 24"><path d="M12 3c3.6 3.4 6 7 6 10.5a6 6 0 0 1-12 0C6 10 8.4 6.4 12 3z"/></svg><h3>' + esc(h) + '</h3><p class="muted">' + esc(p) + "</p></div>";
  }
  function rerender() { view === "saved" ? renderSaved() : renderGen(current); }

  // ---------- helpers ----------
  function copy(text, msg) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(
      function () { toast(msg || "Copied"); }, function () { prompt("Copy:", text); });
  }
  function toast(m) { var t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, 2200); }
  function conceptFromCard(el) {
    var id = +el.getAttribute("data-id");
    var inGen = current.find(function (c) { return c.pfp.seed === id; });
    if (inGen) return inGen;
    return savedList().find(function (c) { return c.pfp.seed === id; });
  }

  // ---------- events ----------
  function onGenerate() {
    if (view === "saved") { view = "gen"; $("#savedBtn").classList.remove("active"); }
    renderGen(generate(+$("#countSel").value));
    $("#hint").hidden = true;
    window.scrollTo({ top: $("#results").offsetTop - 70, behavior: "smooth" });
  }

  document.addEventListener("click", function (e) {
    var act = e.target.closest("[data-act]"), copyEl = e.target.closest("[data-copy]");
    if (copyEl && !act) { copy(copyEl.getAttribute("data-copy"), "Copied " + copyEl.getAttribute("data-copy").split("\n")[0]); return; }
    if (!act) return;
    var card = act.closest(".card"); if (!card) return;
    var c = conceptFromCard(card); if (!c) return;
    var a = act.getAttribute("data-act");

    if (a === "restyle") { c.pfp.style = STYLES[(STYLES.indexOf(c.pfp.style) + 1) % STYLES.length]; $(".pfp", card).innerHTML = pfpSvg(c.pfp, 72); if (view === "saved") store.set("saved", savedList()); }
    else if (a === "recolor") { c.pfp.pal = pick(PALETTES).slice(); c.pfp.seed = Math.floor(Math.random() * 1e6); card.setAttribute("data-id", c.pfp.seed); $(".pfp", card).innerHTML = pfpSvg(c.pfp, 72); persistIfSaved(c); }
    else if (a === "dlpfp") exportPng(c);
    else if (a === "copyhandles") copy(c.handles.map(function (h) { return "@" + h; }).join("\n"), "Usernames copied");
    else if (a === "copybio") copy(c.bio, "Bio copied");
    else if (a === "copyposts") copy(c.posts.map(function (p, i) { return (i + 1) + ". " + p.text; }).join("\n"), "Video list copied");
    else if (a === "save") { var on = toggleSave(c); var b = act; b.classList.toggle("on", on); b.innerHTML = b.innerHTML.replace(/Save(d)?/, on ? "Saved" : "Save"); toast(on ? "Saved to your list" : "Removed"); }
    else if (a === "remove") { toggleSave(c); renderSaved(); }
    else if (a === "reroll") {
      var niche = N.find(function (x) { return x.id === c.nicheId; });
      var agent = AGENTS.find(function (x) { return x.name === c.agent; });
      var nc = buildConcept(niche, agent);
      var idx = current.findIndex(function (x) { return x.pfp.seed === c.pfp.seed; });
      if (idx >= 0) current[idx] = nc;
      card.outerHTML = conceptCard(nc);
    }
  });
  function persistIfSaved(c) {
    var list = savedList(), i = list.findIndex(function (x) { return x.nicheId === c.nicheId && x.displayName === c.displayName; });
    if (i >= 0) { list[i] = c; store.set("saved", list); }
  }

  $("#genBtn").addEventListener("click", onGenerate);
  $("#moreBtn").addEventListener("click", function () { renderGen(current.concat(generate(+$("#countSel").value))); });
  $("#savedBtn").addEventListener("click", function () {
    view = view === "saved" ? "gen" : "saved";
    $("#savedBtn").classList.toggle("active", view === "saved");
    $("#hint").hidden = true;
    if (view === "saved") renderSaved(); else renderGen(current);
  });
  $("#themeBtn").addEventListener("click", function () {
    var dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    var next = dark ? "light" : "dark"; document.documentElement.dataset.theme = next;
    try { localStorage.setItem("hatch.theme", JSON.stringify(next)); } catch (e) {}
  });

  // ---------- init ----------
  (function init() {
    var cats = []; N.forEach(function (n) { if (cats.indexOf(n.cat) < 0) cats.push(n.cat); });
    $("#catSel").insertAdjacentHTML("beforeend", cats.sort().map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + "</option>"; }).join(""));
    updateSavedCount();
    renderGen(generate(3));
  })();
})();
