/* The Dark Side — resource tree.
   Branch: [name, [children...]]
   Leaf:   [name, url, flags, description]
   flags: T = tool you install and run yourself, D = Google dork / search operator,
          R = registration required, M = edit the URL by hand to search. */
window.DARKSIDE_DATA = ["The Dark Side", [
  ["Username", [
    ["Username Search Engines", [
      ["WhatsMyName", "https://whatsmyname.app/", "", "Checks a username on 600+ sites at once"],
      ["Namechk", "https://namechk.com/", "", "Username and domain availability across platforms"],
      ["Instant Username Search", "https://instantusername.com/", "", "Live availability check on popular sites"],
      ["KnowEm", "https://knowem.com/", "", "Username check across social networks"],
      ["UserSearch.org", "https://usersearch.org/", "", "Username search across sites and forums"]
    ]],
    ["Command-line Tools", [
      ["Sherlock", "https://github.com/sherlock-project/sherlock", "T", "Hunts a username across 400+ sites"],
      ["Maigret", "https://github.com/soxoj/maigret", "T", "Sherlock fork that builds a profile report"],
      ["Blackbird", "https://github.com/p1ngul1n0/blackbird", "T", "Fast username and email account search"],
      ["Social Analyzer", "https://github.com/qeeqbox/social-analyzer", "T", "Finds and scores profiles across 1000+ sites"],
      ["WhatsMyName data", "https://github.com/WebBreacher/WhatsMyName", "T", "The site list behind many username tools"]
    ]],
    ["Platform Profile URLs", [
      ["GitHub profile", "https://github.com/USERNAME", "M", "Replace USERNAME"],
      ["Reddit profile", "https://www.reddit.com/user/USERNAME", "M", "Replace USERNAME"],
      ["X profile", "https://x.com/USERNAME", "M", "Replace USERNAME"],
      ["Keybase profile", "https://keybase.io/USERNAME", "M", "Linked identities and keys"]
    ]]
  ]],
  ["Email Address", [
    ["Breach Data", [
      ["Have I Been Pwned", "https://haveibeenpwned.com/", "", "Which known breaches an email appears in"],
      ["DeHashed", "https://dehashed.com/", "R", "Searchable breach records"],
      ["Intelligence X", "https://intelx.io/", "R", "Leaks, pastes and darknet archive search"],
      ["LeakCheck", "https://leakcheck.io/", "R", "Breach lookup by email, username or phone"],
      ["Snusbase", "https://snusbase.com/", "R", "Breach database search"],
      ["BreachDirectory", "https://breachdirectory.org/", "", "Free partial breach lookup"]
    ]],
    ["Email Finders & Verification", [
      ["Hunter", "https://hunter.io/", "R", "Find a company's email pattern and addresses"],
      ["Hunter Email Verifier", "https://hunter.io/email-verifier", "R", "Check if an address can receive mail"],
      ["Verifalia", "https://verifalia.com/validate-email", "", "Free single-address validation"],
      ["Epieos", "https://epieos.com/", "", "Accounts and Google profile linked to an email"],
      ["EmailRep", "https://emailrep.io/", "", "Reputation and risk of an address"],
      ["Gravatar", "https://gravatar.com/", "", "Avatar and profile tied to an email hash"]
    ]],
    ["Header Analysis", [
      ["Google Admin Toolbox: Messageheader", "https://toolbox.googleapps.com/apps/messageheader/", "", "Parse headers, hops and delays"],
      ["MXToolbox Header Analyzer", "https://mxtoolbox.com/EmailHeaders.aspx", "", "Headers with SPF, DKIM and blocklist checks"]
    ]],
    ["Command-line Tools", [
      ["holehe", "https://github.com/megadose/holehe", "T", "Which sites an email is registered on"],
      ["theHarvester", "https://github.com/laramies/theHarvester", "T", "Emails, hosts and names for a domain"],
      ["GHunt", "https://github.com/mxrch/GHunt", "T", "Investigate Google accounts"],
      ["h8mail", "https://github.com/khast3x/h8mail", "T", "Email breach hunting"],
      ["Mailcat", "https://github.com/sharsil/mailcat", "T", "Find addresses by nickname across providers"]
    ]]
  ]],
  ["Domain Name", [
    ["Whois", [
      ["ICANN Lookup", "https://lookup.icann.org/", "", "Official RDAP registration data"],
      ["DomainTools Whois", "https://whois.domaintools.com/", "", "Whois with hosting history teaser"],
      ["who.is", "https://who.is/", "", "Whois, DNS and site info"],
      ["ViewDNS.info", "https://viewdns.info/", "", "Reverse IP, reverse whois and many DNS tools"],
      ["Whoxy", "https://www.whoxy.com/", "", "Whois history and reverse whois"],
      ["WhoisXML API", "https://whois.whoisxmlapi.com/", "R", "Whois and historical records"]
    ]],
    ["DNS Records", [
      ["DNSDumpster", "https://dnsdumpster.com/", "", "Maps a domain's DNS and hosts"],
      ["SecurityTrails", "https://securitytrails.com/", "R", "Current and historical DNS"],
      ["MXToolbox", "https://mxtoolbox.com/", "", "MX, SPF, DMARC and blocklist checks"],
      ["Google Admin Toolbox: Dig", "https://toolbox.googleapps.com/apps/dig/", "", "Query any DNS record type"],
      ["DNSViz", "https://dnsviz.net/", "", "Visualise DNSSEC and DNS health"],
      ["Robtex", "https://www.robtex.com/", "", "DNS, IP and network relationships"],
      ["DNSlytics", "https://dnslytics.com/", "", "Reverse lookups including analytics IDs"],
      ["HackerTarget tools", "https://hackertarget.com/ip-tools/", "", "Free DNS, whois and reverse IP tools"]
    ]],
    ["Subdomains & Certificates", [
      ["crt.sh", "https://crt.sh/", "", "Certificate transparency search"],
      ["Cert Spotter", "https://sslmate.com/certspotter/", "", "Certificate transparency monitoring"],
      ["Censys Search", "https://search.censys.io/", "R", "Hosts and certificates"],
      ["Subfinder", "https://github.com/projectdiscovery/subfinder", "T", "Passive subdomain discovery"],
      ["OWASP Amass", "https://github.com/owasp-amass/amass", "T", "In-depth attack surface mapping"],
      ["httpx", "https://github.com/projectdiscovery/httpx", "T", "Probe which hosts serve web pages"]
    ]],
    ["Site Analysis", [
      ["urlscan.io", "https://urlscan.io/", "", "Scan a site: requests, screenshot, links"],
      ["VirusTotal", "https://www.virustotal.com/", "", "Reputation, relations and passive DNS"],
      ["BuiltWith", "https://builtwith.com/", "", "Technology stack and shared tracking IDs"],
      ["Wappalyzer", "https://www.wappalyzer.com/", "", "Detect technologies on a site"],
      ["Similarweb", "https://www.similarweb.com/", "", "Traffic estimates and sources"],
      ["Netcraft Site Report", "https://sitereport.netcraft.com/", "", "Hosting history and site tech"],
      ["SpyOnWeb", "https://spyonweb.com/", "", "Sites sharing analytics or AdSense IDs"],
      ["PublicWWW", "https://publicwww.com/", "", "Search the source code of millions of sites"],
      ["SSL Labs", "https://www.ssllabs.com/ssltest/", "", "Deep TLS configuration test"],
      ["Security Headers", "https://securityheaders.com/", "", "HTTP security header grade"]
    ]],
    ["Typosquatting", [
      ["dnstwist (web)", "https://dnstwist.it/", "", "Find lookalike domains"],
      ["dnstwist", "https://github.com/elceef/dnstwist", "T", "Domain permutation engine"],
      ["URLVoid", "https://www.urlvoid.com/", "", "Domain reputation across blocklists"]
    ]]
  ]],
  ["IP & MAC Address", [
    ["Geolocation", [
      ["IPinfo", "https://ipinfo.io/", "", "Location, ASN, company and privacy flags"],
      ["IPLocation.net", "https://www.iplocation.net/", "", "Compare several geolocation databases"],
      ["IP2Location demo", "https://www.ip2location.com/demo", "", "Geolocation and proxy detection"]
    ]],
    ["Internet-wide Scanners", [
      ["Shodan", "https://www.shodan.io/", "R", "Search engine for internet-connected devices"],
      ["Censys Search", "https://search.censys.io/", "R", "Hosts, services and certificates"],
      ["GreyNoise Visualizer", "https://viz.greynoise.io/", "", "Is this IP mass-scanning the internet?"],
      ["ZoomEye", "https://www.zoomeye.org/", "R", "Cyberspace search engine"],
      ["FOFA", "https://en.fofa.info/", "R", "Asset search engine"],
      ["Netlas", "https://app.netlas.io/", "R", "Hosts, DNS and whois search"],
      ["Criminal IP", "https://www.criminalip.io/", "R", "Asset search with threat scoring"]
    ]],
    ["Reputation", [
      ["AbuseIPDB", "https://www.abuseipdb.com/", "", "Community abuse reports"],
      ["Cisco Talos Reputation", "https://talosintelligence.com/reputation_center", "", "Email and web reputation"],
      ["Spamhaus Check", "https://check.spamhaus.org/", "", "Is an IP or domain blocklisted?"],
      ["IPVoid", "https://www.ipvoid.com/", "", "IP blocklist check"],
      ["Spur", "https://spur.us/", "", "VPN, proxy and residential-proxy context"]
    ]],
    ["BGP & ASN", [
      ["Hurricane Electric BGP Toolkit", "https://bgp.he.net/", "", "Prefixes, peers and ASN details"],
      ["bgp.tools", "https://bgp.tools/", "", "Modern BGP and ASN explorer"],
      ["RIPEstat", "https://stat.ripe.net/", "", "Routing, registration and history"],
      ["PeeringDB", "https://www.peeringdb.com/", "", "Where networks interconnect"]
    ]],
    ["Scanning (your own networks)", [
      ["Nmap", "https://nmap.org/", "T", "Network discovery and port scanning"],
      ["masscan", "https://github.com/robertdavidgraham/masscan", "T", "Very fast port scanner"]
    ]],
    ["Wireless & Cell", [
      ["WiGLE", "https://wigle.net/", "R", "Map of Wi-Fi networks and cell towers"],
      ["OpenCelliD", "https://opencellid.org/", "R", "Open database of cell towers"],
      ["CellMapper", "https://www.cellmapper.net/", "", "Crowd-sourced cell coverage maps"]
    ]],
    ["MAC Vendor Lookup", [
      ["MAC Vendors", "https://macvendors.com/", "", "Manufacturer from a MAC address"],
      ["Wireshark OUI Lookup", "https://www.wireshark.org/tools/oui-lookup.html", "", "Vendor prefix lookup"]
    ]],
    ["Tor Exit Check", [
      ["ExoneraTor", "https://metrics.torproject.org/exonerator.html", "", "Was an IP a Tor relay on a date?"],
      ["Tor Relay Search", "https://metrics.torproject.org/rs.html", "", "Details of Tor relays"]
    ]]
  ]],
  ["Images & Videos", [
    ["Reverse Image Search", [
      ["Google Lens", "https://lens.google.com/", "", "Best for objects, places and products"],
      ["Bing Visual Search", "https://www.bing.com/visualsearch", "", "Good second opinion"],
      ["Yandex Images", "https://yandex.com/images/", "", "Strong for faces of places and buildings"],
      ["TinEye", "https://tineye.com/", "", "Finds the oldest copy of an image"]
    ]],
    ["Image Forensics", [
      ["FotoForensics", "https://fotoforensics.com/", "", "Error level analysis"],
      ["Forensically", "https://29a.ch/photo-forensics/", "", "Clone detection, ELA, noise analysis"],
      ["Photopea", "https://www.photopea.com/", "", "Free in-browser editor for enhancing images"],
      ["Content Credentials Verify", "https://contentcredentials.org/verify", "", "Read C2PA provenance data"],
      ["Hive AI-generated detector", "https://hivemoderation.com/ai-generated-content-detection", "", "Estimate if an image is AI-made"]
    ]],
    ["Video Verification", [
      ["InVID-WeVerify plugin", "https://www.invid-project.eu/tools-and-services/invid-verification-plugin/", "", "Keyframes, metadata and reverse search"],
      ["YouTube Metadata", "https://mattw.io/youtube-metadata/", "", "Exact upload time and video details"],
      ["YouTube Geofind", "https://mattw.io/youtube-geofind/", "", "Find YouTube videos by location"],
      ["Filmot", "https://filmot.com/", "", "Search inside YouTube subtitles"],
      ["Citizen Evidence Lab", "https://citizenevidence.org/", "", "Amnesty's video verification guides"],
      ["yt-dlp", "https://github.com/yt-dlp/yt-dlp", "T", "Download video from 1000+ sites"]
    ]]
  ]],
  ["Social Networks", [
    ["X (Twitter)", [
      ["Advanced Search", "https://x.com/search-advanced", "R", "Filter posts by user, date and words"],
      ["X Pro", "https://pro.x.com/", "R", "Column view for monitoring"]
    ]],
    ["Meta", [
      ["Meta Ad Library", "https://www.facebook.com/ads/library/", "", "All ads running on Facebook and Instagram"],
      ["Facebook Search", "https://www.facebook.com/search/top", "R", "People, posts and pages"],
      ["Instagram hashtag", "https://www.instagram.com/explore/tags/TAG/", "M", "Replace TAG"]
    ]],
    ["YouTube", [
      ["YouTube Search", "https://www.youtube.com/results?search_query=", "", "Use filters for upload date"],
      ["Social Blade", "https://socialblade.com/", "", "Channel growth and statistics"]
    ]],
    ["Reddit", [
      ["Reddit Search", "https://www.reddit.com/search/", "", "Posts, comments and communities"],
      ["Reveddit", "https://www.reveddit.com/", "", "See removed Reddit content"],
      ["Arctic Shift", "https://arctic-shift.photon-reddit.com/", "", "Search Reddit's archive"]
    ]],
    ["TikTok", [
      ["TikTok Search", "https://www.tiktok.com/search", "", "Videos, users and sounds"],
      ["Exolyt", "https://exolyt.com/", "R", "TikTok analytics"]
    ]],
    ["Other Platforms", [
      ["Bluesky Search", "https://bsky.app/search", "", "Posts and people on Bluesky"],
      ["Mastodon instances", "https://instances.social/", "", "Find Fediverse servers"],
      ["LinkedIn People Search", "https://www.linkedin.com/search/results/people/", "R", "Professional profiles"],
      ["Snap Map", "https://map.snapchat.com/", "", "Public Snaps on a map"],
      ["TwitchTracker", "https://twitchtracker.com/", "", "Twitch streamer statistics"],
      ["VK Search", "https://vk.com/search", "R", "Russian social network"],
      ["Pinterest Search", "https://www.pinterest.com/search/pins/", "", "Pins and boards"]
    ]]
  ]],
  ["Messaging Apps", [
    ["Telegram", [
      ["Telemetr", "https://telemetr.io/", "", "Telegram channel search and stats"],
      ["TGStat", "https://tgstat.com/", "", "Telegram channel catalogue and analytics"]
    ]],
    ["Discord", [
      ["Disboard", "https://disboard.org/", "", "Public Discord server directory"],
      ["discord.id", "https://discord.id/", "", "Look up a Discord user ID"]
    ]],
    ["WhatsApp", [
      ["Click to chat", "https://wa.me/NUMBER", "M", "Replace NUMBER (international format, digits only)"]
    ]]
  ]],
  ["Phone Numbers", [
    ["Free Carrier Lookup", "https://freecarrierlookup.com/", "", "Carrier and line type"],
    ["CountryCode.org", "https://countrycode.org/", "", "International dialling codes"],
    ["Numverify", "https://numverify.com/", "R", "Validate numbers and get carrier"],
    ["Truecaller", "https://www.truecaller.com/", "R", "Caller ID and spam reports"],
    ["PhoneInfoga", "https://github.com/sundowndev/phoneinfoga", "T", "Phone number recon framework"]
  ]],
  ["Search Engines", [
    ["General", [
      ["Google", "https://www.google.com/", "", "Largest index"],
      ["Bing", "https://www.bing.com/", "", "Different index and ranking from Google"],
      ["DuckDuckGo", "https://duckduckgo.com/", "", "Private search"],
      ["Brave Search", "https://search.brave.com/", "", "Its own independent index"],
      ["Startpage", "https://www.startpage.com/", "", "Google results without tracking"],
      ["Yandex", "https://yandex.com/", "", "Best for Russian-language content"],
      ["Baidu", "https://www.baidu.com/", "", "Best for Chinese-language content"],
      ["Naver", "https://www.naver.com/", "", "Best for Korean-language content"],
      ["Seznam", "https://www.seznam.cz/", "", "Czech search engine"],
      ["Qwant", "https://www.qwant.com/", "", "European search engine"],
      ["Yahoo Search", "https://search.yahoo.com/", "", "Bing-backed with its own extras"],
      ["Mojeek", "https://www.mojeek.com/", "", "Independent crawler"],
      ["Marginalia", "https://search.marginalia.nu/", "", "Finds small, non-commercial sites"],
      ["Kagi", "https://kagi.com/", "R", "Paid, ad-free search"],
      ["Perplexity", "https://www.perplexity.ai/", "", "AI answers with sources"]
    ]],
    ["Dorks & Operators", [
      ["Google Hacking Database", "https://www.exploit-db.com/google-hacking-database", "D", "Thousands of ready-made dorks"],
      ["Google Advanced Search", "https://www.google.com/advanced_search", "D", "Build operators with a form"],
      ["DorkSearch", "https://dorksearch.com/", "D", "Dork builder and library"]
    ]],
    ["Academic", [
      ["Google Scholar", "https://scholar.google.com/", "", "Papers, citations and authors"],
      ["Semantic Scholar", "https://www.semanticscholar.org/", "", "AI-assisted paper search"],
      ["Internet Archive Scholar", "https://scholar.archive.org/", "", "Preserved research papers"]
    ]],
    ["Metasearch", [
      ["SearXNG instances", "https://searx.space/", "", "Privacy metasearch servers"]
    ]]
  ]],
  ["Code & Developers", [
    ["Code Search", [
      ["GitHub Search", "https://github.com/search", "", "Code, commits, issues and users"],
      ["GitLab Explore", "https://gitlab.com/explore", "", "Public GitLab projects"],
      ["grep.app", "https://grep.app/", "", "Regex search over a million repos"],
      ["Sourcegraph", "https://sourcegraph.com/search", "", "Code search across open source"],
      ["GH Archive", "https://www.gharchive.org/", "", "Archive of public GitHub activity"]
    ]],
    ["Package Registries", [
      ["npm", "https://www.npmjs.com/", "", "JavaScript packages and maintainers"],
      ["PyPI", "https://pypi.org/", "", "Python packages and maintainers"],
      ["Docker Hub", "https://hub.docker.com/", "", "Public container images"],
      ["Postman API Network", "https://www.postman.com/explore", "", "Public API collections"]
    ]],
    ["Secrets in Code", [
      ["TruffleHog", "https://github.com/trufflesecurity/trufflehog", "T", "Find leaked credentials in repos"],
      ["Gitleaks", "https://github.com/gitleaks/gitleaks", "T", "Scan git history for secrets"]
    ]],
    ["Q&A", [
      ["Stack Overflow", "https://stackoverflow.com/", "", "Developer questions and profiles"]
    ]]
  ]],
  ["Documents & Files", [
    ["DocumentCloud", "https://www.documentcloud.org/", "", "Documents published by newsrooms"],
    ["Scribd", "https://www.scribd.com/", "", "Uploaded documents and books"],
    ["SlideShare", "https://www.slideshare.net/", "", "Presentation decks"],
    ["Internet Archive texts", "https://archive.org/details/texts", "", "Millions of digitised texts"],
    ["Open Library", "https://openlibrary.org/", "", "Book catalogue and borrowing"],
    ["WorldCat", "https://search.worldcat.org/", "", "Which libraries hold an item"],
    ["Pastebin", "https://pastebin.com/", "", "Public pastes"],
    ["Files on a site (dork)", "https://www.google.com/search?q=site%3AEXAMPLE.COM+filetype%3Apdf", "DM", "Replace EXAMPLE.COM and file type"]
  ]],
  ["Geolocation & Maps", [
    ["Maps", [
      ["Google Maps", "https://www.google.com/maps", "", "Maps, Street View and reviews"],
      ["Google Earth", "https://earth.google.com/web/", "", "3D imagery and historical layers"],
      ["Google Earth Pro", "https://www.google.com/earth/about/versions/", "T", "Desktop app with historical imagery"],
      ["OpenStreetMap", "https://www.openstreetmap.org/", "", "Open, very detailed map"],
      ["Bing Maps", "https://www.bing.com/maps", "", "Different imagery from Google"],
      ["Apple Maps", "https://maps.apple.com/", "", "Apple's map on the web"],
      ["HERE WeGo", "https://wego.here.com/", "", "HERE map data"],
      ["Yandex Maps", "https://yandex.com/maps", "", "Best for Russia and nearby"],
      ["Baidu Maps", "https://map.baidu.com/", "", "Best for China"],
      ["Naver Map", "https://map.naver.com/", "", "Best for South Korea"],
      ["Mapy.com", "https://mapy.com/", "", "Detailed European maps"],
      ["Wikimapia", "https://wikimapia.org/", "", "User-labelled places"]
    ]],
    ["Street-level Imagery", [
      ["Mapillary", "https://www.mapillary.com/app", "", "Crowd-sourced street photos"],
      ["KartaView", "https://kartaview.org/", "", "Open street-level imagery"]
    ]],
    ["Analysis", [
      ["SunCalc", "https://www.suncalc.org/", "", "Sun position and shadows for any time"],
      ["ShadeMap", "https://shademap.app/", "", "Shadows from terrain and buildings"],
      ["Overpass Turbo", "https://overpass-turbo.eu/", "", "Query OpenStreetMap features"],
      ["Bellingcat OSM Search", "https://osm-search.bellingcat.com/", "", "Find places by nearby features"],
      ["PeakVisor", "https://peakvisor.com/", "", "Identify mountains on a skyline"],
      ["MapChecking", "https://www.mapchecking.com/", "", "Estimate crowd sizes"],
      ["GeoNames", "https://www.geonames.org/", "", "Gazetteer of place names"],
      ["what3words", "https://what3words.com/", "", "Decode three-word addresses"]
    ]],
    ["Weather & Time", [
      ["Meteostat", "https://meteostat.net/", "", "Historical weather data"],
      ["Weather Underground history", "https://www.wunderground.com/history", "", "Past weather at stations"],
      ["Windy", "https://www.windy.com/", "", "Live weather maps"],
      ["Time and Date", "https://www.timeanddate.com/", "", "Time zones, sunrise and sunset"]
    ]]
  ]],
  ["Satellite Imagery", [
    ["Sentinel Hub EO Browser", "https://apps.sentinel-hub.com/eo-browser/", "R", "Free Sentinel and Landsat imagery"],
    ["Copernicus Browser", "https://browser.dataspace.copernicus.eu/", "", "Official Sentinel data browser"],
    ["NASA Worldview", "https://worldview.earthdata.nasa.gov/", "", "Daily global imagery"],
    ["NASA FIRMS", "https://firms.modaps.eosdis.nasa.gov/map/", "", "Active fires worldwide"],
    ["USGS EarthExplorer", "https://earthexplorer.usgs.gov/", "R", "Landsat and aerial archive"],
    ["Zoom Earth", "https://zoom.earth/", "", "Near real-time satellite map"],
    ["Soar", "https://soar.earth/", "", "Community maps and imagery"]
  ]],
  ["Infrastructure", [
    ["Open Infrastructure Map", "https://openinframap.org/", "", "Power lines, telecoms, pipelines"],
    ["Submarine Cable Map", "https://www.submarinecablemap.com/", "", "Undersea internet cables"],
    ["Cloudflare Radar", "https://radar.cloudflare.com/", "", "Internet traffic and outages"],
    ["IODA", "https://ioda.inetintel.cc.gatech.edu/", "", "Internet outage detection by country"],
    ["Downdetector", "https://downdetector.com/", "", "User-reported service outages"]
  ]],
  ["Public Records", [
    ["Courts & Law", [
      ["CourtListener", "https://www.courtlistener.com/", "", "US court opinions and dockets"],
      ["PACER", "https://pacer.uscourts.gov/", "R", "US federal court records"],
      ["BAILII", "https://www.bailii.org/", "", "UK and Irish case law"],
      ["CanLII", "https://www.canlii.org/", "", "Canadian case law"],
      ["AustLII", "https://www.austlii.edu.au/", "", "Australian case law"],
      ["EUR-Lex", "https://eur-lex.europa.eu/", "", "EU law"],
      ["The Gazette (UK)", "https://www.thegazette.co.uk/", "", "Official UK notices"]
    ]],
    ["Government & Politics", [
      ["FEC Campaign Finance", "https://www.fec.gov/data/", "", "US political donations"],
      ["OpenSecrets", "https://www.opensecrets.org/", "", "Money in US politics"],
      ["USAspending", "https://www.usaspending.gov/", "", "US federal contracts and grants"],
      ["FARA eFile", "https://efile.fara.gov/", "", "US foreign agent registrations"],
      ["Federal Register", "https://www.federalregister.gov/", "", "US rules and notices"],
      ["UK Electoral Commission", "https://search.electoralcommission.org.uk/", "", "UK political donations"],
      ["LittleSis", "https://littlesis.org/", "", "Who-knows-who of the powerful"],
      ["Data.gov", "https://data.gov/", "", "US open data"]
    ]],
    ["Sanctions & Wanted", [
      ["OFAC Sanctions Search", "https://sanctionssearch.ofac.treas.gov/", "", "US sanctions list"],
      ["OpenSanctions", "https://www.opensanctions.org/", "", "Global sanctions and PEPs"],
      ["EU Sanctions Map", "https://www.sanctionsmap.eu/", "", "EU restrictive measures"],
      ["UK Sanctions List", "https://www.gov.uk/government/publications/the-uk-sanctions-list", "", "UK designations"],
      ["Interpol Red Notices", "https://www.interpol.int/en/How-we-work/Notices/Red-Notices/View-Red-Notices", "", "Public red notices"],
      ["FBI Most Wanted", "https://www.fbi.gov/wanted", "", "FBI wanted lists"],
      ["Europe's Most Wanted", "https://eumostwanted.eu/", "", "Europol's list"]
    ]],
    ["Patents & Trademarks", [
      ["Google Patents", "https://patents.google.com/", "", "Global patent search"],
      ["Espacenet", "https://worldwide.espacenet.com/", "", "European Patent Office search"],
      ["USPTO Trademark Search", "https://tmsearch.uspto.gov/", "", "US trademarks"],
      ["WIPO Global Brand Database", "https://branddb.wipo.int/", "", "Trademarks worldwide"]
    ]],
    ["FOIA", [
      ["MuckRock", "https://www.muckrock.com/", "", "File and read public records requests"]
    ]]
  ]],
  ["Business Records", [
    ["Company Registries", [
      ["OpenCorporates", "https://opencorporates.com/", "", "200M+ companies worldwide"],
      ["Companies House (UK)", "https://find-and-update.company-information.service.gov.uk/", "", "UK companies, officers and filings"],
      ["SEC EDGAR", "https://www.sec.gov/edgar/search/", "", "US public company filings"],
      ["GLEIF LEI Search", "https://search.gleif.org/", "", "Legal entities and parent companies"],
      ["e-Justice business registers", "https://e-justice.europa.eu/", "", "Links to EU national registers"],
      ["Wikidata", "https://www.wikidata.org/", "", "Structured data on companies and people"]
    ]],
    ["Investigations & Leaks", [
      ["ICIJ Offshore Leaks", "https://offshoreleaks.icij.org/", "", "Panama, Paradise and Pandora papers"],
      ["OCCRP Aleph", "https://aleph.occrp.org/", "R", "Huge archive of investigative records"]
    ]],
    ["Nonprofits", [
      ["ProPublica Nonprofit Explorer", "https://projects.propublica.org/nonprofits/", "", "US nonprofit tax filings"],
      ["UK Charity Register", "https://register-of-charities.charitycommission.gov.uk/", "", "UK charities"]
    ]],
    ["Company Intel", [
      ["Crunchbase", "https://www.crunchbase.com/", "R", "Startups, funding and people"],
      ["ImportYeti", "https://www.importyeti.com/", "", "US shipping records and suppliers"],
      ["Panjiva", "https://panjiva.com/", "R", "Global trade data"],
      ["Glassdoor", "https://www.glassdoor.com/", "", "Employee reviews and salaries"],
      ["Trustpilot", "https://www.trustpilot.com/", "", "Customer reviews"],
      ["Better Business Bureau", "https://www.bbb.org/", "", "Complaints and ratings"]
    ]]
  ]],
  ["Transportation", [
    ["Aviation", [
      ["Flightradar24", "https://www.flightradar24.com/", "", "Live flight tracking"],
      ["ADS-B Exchange", "https://globe.adsbexchange.com/", "", "Unfiltered flight tracking"],
      ["FlightAware", "https://www.flightaware.com/", "", "Flight tracking and history"],
      ["RadarBox", "https://www.radarbox.com/", "", "Flight tracking"],
      ["Plane Finder", "https://planefinder.net/", "", "Flight tracking"],
      ["FAA Aircraft Registry", "https://registry.faa.gov/aircraftinquiry/", "", "US aircraft owners by N-number"],
      ["Planespotters", "https://www.planespotters.net/", "", "Airframe and fleet histories"],
      ["JetPhotos", "https://www.jetphotos.com/", "", "Aircraft photos by registration"]
    ]],
    ["Maritime", [
      ["MarineTraffic", "https://www.marinetraffic.com/", "", "Live ship tracking"],
      ["VesselFinder", "https://www.vesselfinder.com/", "", "Ship positions and details"],
      ["MyShipTracking", "https://www.myshiptracking.com/", "", "Free ship tracking"],
      ["Global Fishing Watch", "https://globalfishingwatch.org/map", "", "Fishing activity and dark vessels"],
      ["Equasis", "https://www.equasis.org/", "R", "Ship ownership and inspections"],
      ["ShipSpotting", "https://www.shipspotting.com/", "", "Ship photos"]
    ]],
    ["Rail", [
      ["OpenRailwayMap", "https://www.openrailwaymap.org/", "", "Railway infrastructure map"]
    ]],
    ["Vehicles", [
      ["NHTSA VIN Decoder", "https://vpic.nhtsa.dot.gov/decoder/", "", "Decode a VIN"],
      ["NHTSA Recalls", "https://www.nhtsa.gov/recalls", "", "US recalls by VIN"],
      ["UK MOT History", "https://www.gov.uk/check-mot-history", "", "MOT results by UK plate"],
      ["UK Vehicle Enquiry", "https://vehicleenquiry.service.gov.uk/", "", "Tax and make by UK plate"],
      ["PlatesMania", "https://platesmania.com/", "", "Photos of vehicles by plate"]
    ]],
    ["Satellites", [
      ["N2YO", "https://www.n2yo.com/", "", "Live satellite tracking"],
      ["CelesTrak", "https://celestrak.org/", "", "Orbital data"],
      ["Heavens-Above", "https://heavens-above.com/", "", "Satellite pass predictions"],
      ["Satellite Map", "https://satellitemap.space/", "", "Constellations in 3D"]
    ]]
  ]],
  ["Archives", [
    ["Wayback Machine", "https://web.archive.org/", "", "Snapshots of the web since 1996"],
    ["archive.today", "https://archive.ph/", "", "On-demand page snapshots"],
    ["Ghostarchive", "https://ghostarchive.org/", "", "Archives pages and videos"],
    ["Memento Time Travel", "https://timetravel.mementoweb.org/", "", "Searches many archives at once"],
    ["UK Web Archive", "https://www.webarchive.org.uk/", "", "Archived UK websites"],
    ["Arquivo.pt", "https://arquivo.pt/", "", "Portuguese web archive"],
    ["Library of Congress Web Archives", "https://www.loc.gov/web-archives/", "", "Curated US collections"],
    ["Common Crawl", "https://commoncrawl.org/", "", "Petabytes of crawl data"],
    ["Common Crawl Index", "https://index.commoncrawl.org/", "", "Search the crawl by URL"],
    ["Wayback snapshot of a URL", "https://web.archive.org/web/*/EXAMPLE.COM", "M", "Replace EXAMPLE.COM"],
    ["waybackurls", "https://github.com/tomnomnom/waybackurls", "T", "List every archived URL for a domain"],
    ["gau", "https://github.com/lc/gau", "T", "Gather known URLs from several archives"]
  ]],
  ["Viral & Trends", [
    ["Trending Now", [
      ["Google Trends: trending now", "https://trends.google.com/trending", "", "Live searches spiking by country"],
      ["X Explore: trending", "https://x.com/explore/tabs/trending", "R", "Official X trending list"],
      ["Trends24", "https://trends24.in/", "", "X trends by country, hour by hour"],
      ["GetDayTrends", "https://getdaytrends.com/", "", "X trends with tweet volumes"],
      ["TikTok Creative Center", "https://ads.tiktok.com/business/creativecenter/trends/hashtag/pc/en", "", "Fastest-growing TikTok hashtags"],
      ["YouTube Charts", "https://charts.youtube.com/", "", "Top videos, songs and artists"],
      ["Reddit: popular", "https://www.reddit.com/r/popular/", "", "What's hot across Reddit"],
      ["Spotify Charts", "https://charts.spotify.com/", "", "Viral and top songs by country"],
      ["Wikipedia Topviews", "https://pageviews.wmcloud.org/topviews/", "", "Most-read Wikipedia pages"],
      ["Exploding Topics", "https://explodingtopics.com/", "", "Topics growing before they peak"],
      ["GitHub trending", "https://github.com/trending", "", "Repos blowing up today"]
    ]],
    ["Memes & Culture", [
      ["Know Your Meme", "https://knowyourmeme.com/", "", "Origins of memes and viral moments"],
      ["Social Blade", "https://socialblade.com/", "", "Creators growing fastest"]
    ]],
    ["Verify Viral Posts", [
      ["InVID-WeVerify plugin", "https://www.invid-project.eu/tools-and-services/invid-verification-plugin/", "", "Check viral videos frame by frame"],
      ["Google Fact Check Explorer", "https://toolbox.google.com/factcheck/explorer", "", "Has this claim been checked?"],
      ["Lead Stories", "https://leadstories.com/", "", "Fact-checks of trending hoaxes"],
      ["News Literacy Project: RumorGuard", "https://www.rumorguard.org/", "", "Viral rumours, explained"]
    ]]
  ]],
  ["Fact-checking & Verification", [
    ["Google Fact Check Explorer", "https://toolbox.google.com/factcheck/explorer", "", "Search fact-checks worldwide"],
    ["Snopes", "https://www.snopes.com/", "", "Rumours and hoaxes"],
    ["PolitiFact", "https://www.politifact.com/", "", "Political claims"],
    ["Full Fact", "https://fullfact.org/", "", "UK fact-checking"],
    ["AFP Fact Check", "https://factcheck.afp.com/", "", "International fact-checks"],
    ["Reuters Fact Check", "https://www.reuters.com/fact-check/", "", "Reuters verification desk"],
    ["Bellingcat", "https://www.bellingcat.com/", "", "Open source investigations"]
  ]],
  ["News & Monitoring", [
    ["Google News", "https://news.google.com/", "", "News aggregator"],
    ["GDELT Project", "https://www.gdeltproject.org/", "", "Global news event database"],
    ["Ground News", "https://ground.news/", "", "Compare coverage across outlets"],
    ["NewsNow", "https://www.newsnow.co.uk/", "", "Fast news aggregator"],
    ["Liveuamap", "https://liveuamap.com/", "", "Conflict events on a map"],
    ["ACLED", "https://acleddata.com/", "R", "Conflict and protest data"],
    ["USGS Earthquakes", "https://earthquake.usgs.gov/earthquakes/map/", "", "Live earthquake map"],
    ["Google Alerts", "https://www.google.com/alerts", "", "Email alerts for new results"],
    ["Talkwalker Alerts", "https://www.talkwalker.com/alerts", "", "Free web and social alerts"],
    ["Feedly", "https://feedly.com/", "R", "RSS reader for monitoring sources"]
  ]],
  ["Translation & Language", [
    ["Google Translate", "https://translate.google.com/", "", "Text, documents and websites"],
    ["DeepL", "https://www.deepl.com/translator", "", "Very natural translations"],
    ["Yandex Translate", "https://translate.yandex.com/", "", "Strong for Russian and Ukrainian"],
    ["Bing Translator", "https://www.bing.com/translator", "", "Microsoft's translator"],
    ["Glosbe", "https://glosbe.com/", "", "Words in real sentence examples"],
    ["Urban Dictionary", "https://www.urbandictionary.com/", "", "Slang meanings"]
  ]],
  ["Threat Intelligence", [
    ["Indicator Lookup", [
      ["AlienVault OTX", "https://otx.alienvault.com/", "", "Community threat pulses"],
      ["Pulsedive", "https://pulsedive.com/", "", "Enriches IPs, domains and URLs"],
      ["IBM X-Force Exchange", "https://exchange.xforce.ibmcloud.com/", "R", "IBM threat intel"],
      ["URLhaus", "https://urlhaus.abuse.ch/", "", "Malware distribution URLs"],
      ["ThreatFox", "https://threatfox.abuse.ch/", "", "Indicators of compromise"],
      ["Feodo Tracker", "https://feodotracker.abuse.ch/", "", "Botnet command servers"],
      ["SSLBL", "https://sslbl.abuse.ch/", "", "Malicious TLS certificates"]
    ]],
    ["Knowledge Bases", [
      ["MITRE ATT&CK", "https://attack.mitre.org/", "", "Adversary tactics and techniques"],
      ["MITRE ATT&CK Groups", "https://attack.mitre.org/groups/", "", "Known threat actors"],
      ["Malpedia", "https://malpedia.caad.fkie.fraunhofer.de/", "", "Malware family encyclopedia"],
      ["LOLBAS", "https://lolbas-project.github.io/", "", "Windows binaries abused by attackers"],
      ["GTFOBins", "https://gtfobins.github.io/", "", "Unix binaries abused by attackers"]
    ]],
    ["Platforms", [
      ["MISP", "https://www.misp-project.org/", "T", "Threat intel sharing platform"],
      ["OpenCTI", "https://github.com/OpenCTI-Platform/opencti", "T", "Cyber threat intel platform"],
      ["Sigma", "https://github.com/SigmaHQ/sigma", "T", "Generic detection rules"]
    ]],
    ["Ransomware", [
      ["ransomware.live", "https://www.ransomware.live/", "", "Tracks ransomware victim posts"],
      ["ID Ransomware", "https://id-ransomware.malwarehunterteam.com/", "", "Identify a ransomware strain"],
      ["No More Ransom", "https://www.nomoreransom.org/", "", "Free decryptors"]
    ]]
  ]],
  ["Vulnerabilities", [
    ["CVE.org", "https://www.cve.org/", "", "Official CVE records"],
    ["NVD", "https://nvd.nist.gov/", "", "CVE scores and details"],
    ["CISA Known Exploited Vulnerabilities", "https://www.cisa.gov/known-exploited-vulnerabilities-catalog", "", "Bugs exploited in the wild"],
    ["EPSS", "https://www.first.org/epss/", "", "Likelihood a CVE gets exploited"],
    ["OSV", "https://osv.dev/", "", "Open source vulnerability database"],
    ["GitHub Advisory Database", "https://github.com/advisories", "", "Package security advisories"],
    ["Exploit-DB", "https://www.exploit-db.com/", "", "Public exploits archive"],
    ["Vulners", "https://vulners.com/", "", "Vulnerability search engine"],
    ["Packet Storm", "https://packetstormsecurity.com/", "", "Advisories and exploits"]
  ]],
  ["Malware Analysis", [
    ["Online Sandboxes", [
      ["VirusTotal", "https://www.virustotal.com/", "", "70+ antivirus engines and relations"],
      ["Hybrid Analysis", "https://www.hybrid-analysis.com/", "", "Free sandbox reports"],
      ["ANY.RUN", "https://any.run/", "R", "Interactive sandbox"],
      ["Triage", "https://tria.ge/", "R", "Fast sandbox with config extraction"],
      ["Joe Sandbox", "https://www.joesandbox.com/", "R", "Deep behavioural analysis"],
      ["CAPE Sandbox", "https://capesandbox.com/", "R", "Payload and config extraction"],
      ["Intezer Analyze", "https://analyze.intezer.com/", "R", "Code reuse analysis"],
      ["UnpacMe", "https://www.unpac.me/", "R", "Automated unpacking"]
    ]],
    ["Samples", [
      ["MalwareBazaar", "https://bazaar.abuse.ch/", "", "Share and search malware samples"]
    ]],
    ["Offline Tools", [
      ["YARA", "https://github.com/VirusTotal/yara", "T", "Pattern-matching rules for malware"],
      ["Detect It Easy", "https://github.com/horsicq/Detect-It-Easy", "T", "Identify packers and compilers"],
      ["Ghidra", "https://ghidra-sre.org/", "T", "NSA reverse-engineering suite"]
    ]]
  ]],
  ["Phishing & URL Analysis", [
    ["PhishTank", "https://phishtank.org/", "", "Community phishing database"],
    ["OpenPhish", "https://openphish.com/", "", "Phishing feed"],
    ["CheckPhish", "https://checkphish.bolster.ai/", "", "Scan a suspicious URL"],
    ["Google Safe Browsing", "https://transparencyreport.google.com/safe-browsing/search", "", "Is a site flagged unsafe?"],
    ["Sucuri SiteCheck", "https://sitecheck.sucuri.net/", "", "Malware and blocklist scan"],
    ["WhereGoes", "https://wheregoes.com/", "", "Follow redirects of short links"],
    ["Browserling", "https://www.browserling.com/", "", "Open a risky link in a remote browser"]
  ]],
  ["Dark Web", [
    ["Tor Browser", "https://www.torproject.org/download/", "T", "Access .onion sites"],
    ["Ahmia (onion search)", "https://ahmia.fi/", "", "Search engine for Tor sites"],
    ["Tor Metrics", "https://metrics.torproject.org/", "", "Tor network statistics"],
    ["I2P", "https://geti2p.net/", "T", "Another anonymous network"]
  ]],
  ["Digital Currency", [
    ["Explorers", [
      ["Blockchair", "https://blockchair.com/", "", "Explorer for 40+ blockchains"],
      ["mempool.space", "https://mempool.space/", "", "Bitcoin explorer"],
      ["Blockstream Explorer", "https://blockstream.info/", "", "Bitcoin explorer"],
      ["Etherscan", "https://etherscan.io/", "", "Ethereum explorer with labels"],
      ["BscScan", "https://bscscan.com/", "", "BNB Chain explorer"],
      ["Polygonscan", "https://polygonscan.com/", "", "Polygon explorer"],
      ["Solscan", "https://solscan.io/", "", "Solana explorer"],
      ["Tronscan", "https://tronscan.org/", "", "Tron explorer (common for USDT)"]
    ]],
    ["Attribution & Tracing", [
      ["WalletExplorer", "https://www.walletexplorer.com/", "", "Bitcoin wallet clustering"],
      ["Arkham Intelligence", "https://intel.arkm.com/", "R", "Entity labels and fund flows"],
      ["Breadcrumbs", "https://www.breadcrumbs.app/", "", "Visual transaction tracing"],
      ["DeBank", "https://debank.com/", "", "DeFi portfolio of any wallet"],
      ["Chainabuse", "https://www.chainabuse.com/", "", "Scam reports for addresses"]
    ]]
  ]],
  ["Metadata", [
    ["Jeffrey's Image Metadata Viewer", "https://exif.regex.info/exif.cgi", "", "Full EXIF from a file or URL"],
    ["Jimpl", "https://jimpl.com/", "", "EXIF and GPS viewer"],
    ["Exif.tools", "https://exif.tools/", "", "Metadata for images and documents"],
    ["Pic2Map", "https://www.pic2map.com/", "", "Plot photo GPS on a map"],
    ["Metadata2Go", "https://www.metadata2go.com/", "", "Metadata for many file types"],
    ["ExifTool", "https://exiftool.org/", "T", "The standard metadata tool"],
    ["MediaInfo", "https://mediaarea.net/en/MediaInfo", "T", "Video and audio metadata"],
    ["FOCA", "https://github.com/ElevenPaths/FOCA", "T", "Metadata from a site's documents"]
  ]],
  ["Encoding & Decoding", [
    ["CyberChef", "https://gchq.github.io/CyberChef/", "", "The Swiss army knife of decoding"],
    ["dCode", "https://www.dcode.fr/", "", "Hundreds of ciphers and solvers"],
    ["quipqiup", "https://quipqiup.com/", "", "Solves substitution ciphers"],
    ["Boxentriq code-breaking", "https://www.boxentriq.com/code-breaking", "", "Cipher identifier and tools"],
    ["Base64 Decode", "https://www.base64decode.org/", "", "Base64 encode and decode"],
    ["Hash Analyzer", "https://www.tunnelsup.com/hash-analyzer/", "", "Identify a hash type"],
    ["CrackStation", "https://crackstation.net/", "", "Look up unsalted hashes"],
    ["Epoch Converter", "https://www.epochconverter.com/", "", "Unix timestamps"],
    ["Unfurl (URL parser)", "https://dfir.blog/unfurl/", "", "Decode the hidden data inside URLs"],
    ["regex101", "https://regex101.com/", "", "Build and test regular expressions"]
  ]],
  ["Frameworks & Suites", [
    ["SpiderFoot", "https://github.com/smicallef/spiderfoot", "T", "Automated recon with 200+ modules"],
    ["Recon-ng", "https://github.com/lanmaster53/recon-ng", "T", "Modular recon framework"],
    ["Maltego", "https://www.maltego.com/", "R", "Link analysis graphs"],
    ["OSINT Industries", "https://www.osintindustries.com/", "R", "Email and phone account lookup"],
    ["Lampyre", "https://lampyre.io/", "R", "Data analysis platform"],
    ["Hunchly", "https://www.hunch.ly/", "R", "Automatically captures your browsing"],
    ["Obsidian", "https://obsidian.md/", "T", "Linked notes for investigations"],
    ["Trace Labs OSINT VM", "https://github.com/tracelabs/tlosint-vm", "T", "Ready-made OSINT virtual machine"],
    ["CSI Linux", "https://csilinux.com/", "T", "Investigation-focused Linux"],
    ["Kali Linux", "https://www.kali.org/", "T", "Security testing Linux"]
  ]],
  ["Browser Extensions", [
    ["Search by Image", "https://github.com/dessant/search-by-image", "T", "Reverse search on 30+ engines in one click"],
    ["SingleFile", "https://github.com/gildas-lormeau/SingleFile", "T", "Save a whole page as one file"],
    ["Mitaka", "https://github.com/ninoseki/mitaka", "T", "Right-click IOC lookups"],
    ["FireShot", "https://getfireshot.com/", "T", "Full-page screenshots"],
    ["Vortimo", "https://www.vortimo.com/", "R", "Tags and organises what you browse"],
    ["uBlock Origin", "https://ublockorigin.com/", "T", "Block ads and trackers"]
  ]],
  ["OpSec & Privacy", [
    ["Operating Systems", [
      ["Tails", "https://tails.net/", "T", "Amnesic live OS over Tor"],
      ["Whonix", "https://www.whonix.org/", "T", "Tor-isolated virtual machines"],
      ["Qubes OS", "https://www.qubes-os.org/", "T", "Security by compartmentalisation"]
    ]],
    ["Browsers & Comms", [
      ["Mullvad Browser", "https://mullvad.net/en/browser", "T", "Anti-fingerprinting browser"],
      ["Firefox Multi-Account Containers", "https://addons.mozilla.org/firefox/addon/multi-account-containers/", "T", "Separate identities in tabs"],
      ["Signal", "https://signal.org/", "T", "Encrypted messaging"],
      ["Proton", "https://proton.me/", "", "Encrypted mail, VPN and drive"],
      ["SimpleLogin", "https://simplelogin.io/", "", "Email aliases"]
    ]],
    ["Check Yourself", [
      ["Cover Your Tracks", "https://coveryourtracks.eff.org/", "", "How unique your browser is"],
      ["BrowserLeaks", "https://browserleaks.com/", "", "What your browser reveals"]
    ]],
    ["Guides", [
      ["Privacy Guides", "https://www.privacyguides.org/", "", "Independent privacy recommendations"],
      ["EFF Surveillance Self-Defense", "https://ssd.eff.org/", "", "Protect yourself from surveillance"]
    ]]
  ]],
  ["Training & Community", [
    ["Learn", [
      ["Bellingcat Toolkit", "https://bellingcat.gitbook.io/toolkit", "", "Bellingcat's tool guide"],
      ["Bellingcat how-tos", "https://www.bellingcat.com/category/resources/how-tos/", "", "Step-by-step investigation guides"],
      ["OSINT Dojo", "https://www.osintdojo.com/", "", "Free learning path"],
      ["IntelTechniques", "https://inteltechniques.com/", "", "Books, podcast and tools"],
      ["SANS SEC487", "https://www.sans.org/cyber-security-courses/open-source-intelligence-gathering/", "R", "Professional OSINT course"],
      ["Awesome OSINT", "https://github.com/jivoi/awesome-osint", "", "Huge curated list"]
    ]],
    ["Practise", [
      ["Trace Labs", "https://www.tracelabs.org/", "", "Missing-persons OSINT CTFs"],
      ["GeoGuessr", "https://www.geoguessr.com/", "R", "Geolocation practice"],
      ["TryHackMe", "https://tryhackme.com/", "R", "Guided security rooms"],
      ["Hack The Box", "https://www.hackthebox.com/", "R", "Security labs and challenges"],
      ["picoCTF", "https://picoctf.org/", "R", "Beginner-friendly CTF"]
    ]],
    ["Community", [
      ["Week in OSINT (Sector035)", "https://sector035.nl/", "", "Weekly tips and tools"],
      ["OSINT Curious", "https://osintcurio.us/", "", "Articles, videos and livestreams"],
      ["r/OSINT", "https://www.reddit.com/r/OSINT/", "", "Reddit community"]
    ]]
  ]]
]];
