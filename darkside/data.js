/* The Dark Side — resource tree.
   Branch: [name, [children...]]
   Leaf:   [name, url, flags]  flags: T = tool you install and run yourself,
           D = Google dork / search operator, R = registration required,
           M = edit the URL by hand to search. */
window.DARKSIDE_DATA = ["The Dark Side", [
  ["Username", [
    ["Username Search Engines", [
      ["WhatsMyName", "https://whatsmyname.app/"],
      ["Namechk", "https://namechk.com/"],
      ["Instant Username Search", "https://instantusername.com/"],
      ["KnowEm", "https://knowem.com/"]
    ]],
    ["Command-line Tools", [
      ["Sherlock", "https://github.com/sherlock-project/sherlock", "T"],
      ["Maigret", "https://github.com/soxoj/maigret", "T"],
      ["Blackbird", "https://github.com/p1ngul1n0/blackbird", "T"]
    ]],
    ["Platform Profile URLs", [
      ["GitHub profile", "https://github.com/USERNAME", "M"],
      ["Reddit profile", "https://www.reddit.com/user/USERNAME", "M"],
      ["X profile", "https://x.com/USERNAME", "M"],
      ["Keybase profile", "https://keybase.io/USERNAME", "M"]
    ]]
  ]],
  ["Email Address", [
    ["Breach Data", [
      ["Have I Been Pwned", "https://haveibeenpwned.com/"],
      ["DeHashed", "https://dehashed.com/", "R"],
      ["Intelligence X", "https://intelx.io/", "R"],
      ["LeakCheck", "https://leakcheck.io/", "R"]
    ]],
    ["Email Finders & Verification", [
      ["Hunter", "https://hunter.io/", "R"],
      ["Hunter Email Verifier", "https://hunter.io/email-verifier", "R"],
      ["Verifalia", "https://verifalia.com/validate-email"],
      ["Epieos", "https://epieos.com/"]
    ]],
    ["Header Analysis", [
      ["Google Admin Toolbox: Messageheader", "https://toolbox.googleapps.com/apps/messageheader/"],
      ["MXToolbox Header Analyzer", "https://mxtoolbox.com/EmailHeaders.aspx"]
    ]],
    ["Command-line Tools", [
      ["holehe", "https://github.com/megadose/holehe", "T"],
      ["theHarvester", "https://github.com/laramies/theHarvester", "T"],
      ["GHunt", "https://github.com/mxrch/GHunt", "T"]
    ]]
  ]],
  ["Domain Name", [
    ["Whois", [
      ["ICANN Lookup", "https://lookup.icann.org/"],
      ["DomainTools Whois", "https://whois.domaintools.com/"],
      ["who.is", "https://who.is/"],
      ["ViewDNS.info", "https://viewdns.info/"]
    ]],
    ["DNS Records", [
      ["DNSDumpster", "https://dnsdumpster.com/"],
      ["SecurityTrails", "https://securitytrails.com/", "R"],
      ["MXToolbox", "https://mxtoolbox.com/"],
      ["Google Admin Toolbox: Dig", "https://toolbox.googleapps.com/apps/dig/"],
      ["DNSViz", "https://dnsviz.net/"]
    ]],
    ["Subdomains & Certificates", [
      ["crt.sh", "https://crt.sh/"],
      ["Censys Search", "https://search.censys.io/", "R"],
      ["Subfinder", "https://github.com/projectdiscovery/subfinder", "T"],
      ["OWASP Amass", "https://github.com/owasp-amass/amass", "T"]
    ]],
    ["Site Analysis", [
      ["urlscan.io", "https://urlscan.io/"],
      ["VirusTotal", "https://www.virustotal.com/"],
      ["BuiltWith", "https://builtwith.com/"],
      ["Wappalyzer", "https://www.wappalyzer.com/"],
      ["Similarweb", "https://www.similarweb.com/"]
    ]]
  ]],
  ["IP & MAC Address", [
    ["Geolocation", [
      ["IPinfo", "https://ipinfo.io/"],
      ["IPLocation.net", "https://www.iplocation.net/"]
    ]],
    ["Internet-wide Scanners", [
      ["Shodan", "https://www.shodan.io/", "R"],
      ["Censys Search", "https://search.censys.io/", "R"],
      ["GreyNoise Visualizer", "https://viz.greynoise.io/"],
      ["ZoomEye", "https://www.zoomeye.org/", "R"]
    ]],
    ["Reputation", [
      ["AbuseIPDB", "https://www.abuseipdb.com/"],
      ["Cisco Talos Reputation", "https://talosintelligence.com/reputation_center"],
      ["Spamhaus Check", "https://check.spamhaus.org/"]
    ]],
    ["BGP & ASN", [
      ["Hurricane Electric BGP Toolkit", "https://bgp.he.net/"],
      ["RIPEstat", "https://stat.ripe.net/"],
      ["PeeringDB", "https://www.peeringdb.com/"]
    ]],
    ["Wireless", [
      ["WiGLE", "https://wigle.net/", "R"]
    ]],
    ["MAC Vendor Lookup", [
      ["MAC Vendors", "https://macvendors.com/"],
      ["Wireshark OUI Lookup", "https://www.wireshark.org/tools/oui-lookup.html"]
    ]],
    ["Tor Exit Check", [
      ["ExoneraTor", "https://metrics.torproject.org/exonerator.html"]
    ]]
  ]],
  ["Images & Videos", [
    ["Reverse Image Search", [
      ["Google Lens", "https://lens.google.com/"],
      ["Bing Visual Search", "https://www.bing.com/visualsearch"],
      ["Yandex Images", "https://yandex.com/images/"],
      ["TinEye", "https://tineye.com/"]
    ]],
    ["Image Forensics", [
      ["FotoForensics", "https://fotoforensics.com/"],
      ["Forensically", "https://29a.ch/photo-forensics/"]
    ]],
    ["Video Verification", [
      ["InVID-WeVerify plugin", "https://www.invid-project.eu/tools-and-services/invid-verification-plugin/"],
      ["YouTube Metadata", "https://mattw.io/youtube-metadata/"],
      ["yt-dlp", "https://github.com/yt-dlp/yt-dlp", "T"]
    ]]
  ]],
  ["Social Networks", [
    ["X (Twitter)", [
      ["Advanced Search", "https://x.com/search-advanced", "R"]
    ]],
    ["Meta", [
      ["Meta Ad Library", "https://www.facebook.com/ads/library/"]
    ]],
    ["Reddit", [
      ["Reddit Search", "https://www.reddit.com/search/"],
      ["Reveddit", "https://www.reveddit.com/"]
    ]],
    ["Telegram", [
      ["Telemetr", "https://telemetr.io/"],
      ["TGStat", "https://tgstat.com/"]
    ]],
    ["Other Platforms", [
      ["TikTok Search", "https://www.tiktok.com/search"],
      ["Bluesky Search", "https://bsky.app/search"],
      ["LinkedIn People Search", "https://www.linkedin.com/search/results/people/", "R"],
      ["GitHub Search", "https://github.com/search"],
      ["Disboard (Discord servers)", "https://disboard.org/"]
    ]]
  ]],
  ["Phone Numbers", [
    ["Free Carrier Lookup", "https://freecarrierlookup.com/"],
    ["CountryCode.org", "https://countrycode.org/"],
    ["PhoneInfoga", "https://github.com/sundowndev/phoneinfoga", "T"]
  ]],
  ["Search Engines", [
    ["General", [
      ["Google", "https://www.google.com/"],
      ["Bing", "https://www.bing.com/"],
      ["DuckDuckGo", "https://duckduckgo.com/"],
      ["Brave Search", "https://search.brave.com/"],
      ["Yandex", "https://yandex.com/"],
      ["Baidu", "https://www.baidu.com/"],
      ["Mojeek", "https://www.mojeek.com/"]
    ]],
    ["Dorks & Operators", [
      ["Google Hacking Database", "https://www.exploit-db.com/google-hacking-database", "D"],
      ["Google Advanced Search", "https://www.google.com/advanced_search", "D"]
    ]],
    ["Source Code", [
      ["grep.app", "https://grep.app/"],
      ["Sourcegraph", "https://sourcegraph.com/search"]
    ]],
    ["Academic", [
      ["Google Scholar", "https://scholar.google.com/"],
      ["Semantic Scholar", "https://www.semanticscholar.org/"],
      ["Internet Archive Scholar", "https://scholar.archive.org/"]
    ]],
    ["News", [
      ["Google News", "https://news.google.com/"],
      ["GDELT Project", "https://www.gdeltproject.org/"]
    ]]
  ]],
  ["Geolocation & Maps", [
    ["Maps & Imagery", [
      ["Google Maps", "https://www.google.com/maps"],
      ["Google Earth", "https://earth.google.com/web/"],
      ["OpenStreetMap", "https://www.openstreetmap.org/"],
      ["Bing Maps", "https://www.bing.com/maps"],
      ["Yandex Maps", "https://yandex.com/maps"],
      ["Wikimapia", "https://wikimapia.org/"]
    ]],
    ["Street-level", [
      ["Mapillary", "https://www.mapillary.com/app"],
      ["KartaView", "https://kartaview.org/"]
    ]],
    ["Satellite", [
      ["Sentinel Hub EO Browser", "https://apps.sentinel-hub.com/eo-browser/", "R"],
      ["NASA Worldview", "https://worldview.earthdata.nasa.gov/"]
    ]],
    ["Analysis", [
      ["SunCalc", "https://www.suncalc.org/"],
      ["Overpass Turbo", "https://overpass-turbo.eu/"],
      ["PeakVisor", "https://peakvisor.com/"]
    ]]
  ]],
  ["Public Records", [
    ["Courts", [
      ["CourtListener", "https://www.courtlistener.com/"],
      ["PACER", "https://pacer.uscourts.gov/", "R"],
      ["The Gazette (UK)", "https://www.thegazette.co.uk/"]
    ]],
    ["Government Spending & Politics", [
      ["FEC Campaign Finance", "https://www.fec.gov/data/"],
      ["OpenSecrets", "https://www.opensecrets.org/"],
      ["USAspending", "https://www.usaspending.gov/"]
    ]],
    ["Sanctions", [
      ["OFAC Sanctions Search", "https://sanctionssearch.ofac.treas.gov/"],
      ["OpenSanctions", "https://www.opensanctions.org/"]
    ]],
    ["Patents", [
      ["Google Patents", "https://patents.google.com/"],
      ["Espacenet", "https://worldwide.espacenet.com/"]
    ]],
    ["FOIA", [
      ["MuckRock", "https://www.muckrock.com/"]
    ]]
  ]],
  ["Business Records", [
    ["Company Registries", [
      ["OpenCorporates", "https://opencorporates.com/"],
      ["Companies House (UK)", "https://find-and-update.company-information.service.gov.uk/"],
      ["SEC EDGAR", "https://www.sec.gov/edgar/search/"],
      ["GLEIF LEI Search", "https://search.gleif.org/"]
    ]],
    ["Investigations & Leaks", [
      ["ICIJ Offshore Leaks", "https://offshoreleaks.icij.org/"],
      ["OCCRP Aleph", "https://aleph.occrp.org/", "R"]
    ]],
    ["Company Intel", [
      ["Crunchbase", "https://www.crunchbase.com/", "R"],
      ["ImportYeti", "https://www.importyeti.com/"]
    ]]
  ]],
  ["Transportation", [
    ["Aviation", [
      ["Flightradar24", "https://www.flightradar24.com/"],
      ["ADS-B Exchange", "https://globe.adsbexchange.com/"],
      ["FlightAware", "https://www.flightaware.com/"],
      ["FAA Aircraft Registry", "https://registry.faa.gov/aircraftinquiry/"]
    ]],
    ["Maritime", [
      ["MarineTraffic", "https://www.marinetraffic.com/"],
      ["VesselFinder", "https://www.vesselfinder.com/"],
      ["Equasis", "https://www.equasis.org/", "R"]
    ]],
    ["Rail", [
      ["OpenRailwayMap", "https://www.openrailwaymap.org/"]
    ]],
    ["Vehicles", [
      ["NHTSA VIN Decoder", "https://vpic.nhtsa.dot.gov/decoder/"]
    ]],
    ["Satellites", [
      ["N2YO", "https://www.n2yo.com/"],
      ["CelesTrak", "https://celestrak.org/"]
    ]]
  ]],
  ["Archives", [
    ["Wayback Machine", "https://web.archive.org/"],
    ["archive.today", "https://archive.ph/"],
    ["Library of Congress Web Archives", "https://www.loc.gov/web-archives/"],
    ["Common Crawl", "https://commoncrawl.org/"],
    ["Wayback snapshot of a URL", "https://web.archive.org/web/*/EXAMPLE.COM", "M"],
    ["waybackurls", "https://github.com/tomnomnom/waybackurls", "T"]
  ]],
  ["Threat Intelligence", [
    ["Indicator Lookup", [
      ["AlienVault OTX", "https://otx.alienvault.com/"],
      ["Pulsedive", "https://pulsedive.com/"],
      ["URLhaus", "https://urlhaus.abuse.ch/"],
      ["ThreatFox", "https://threatfox.abuse.ch/"]
    ]],
    ["Vulnerabilities", [
      ["CISA Known Exploited Vulnerabilities", "https://www.cisa.gov/known-exploited-vulnerabilities-catalog"],
      ["NVD", "https://nvd.nist.gov/"],
      ["Exploit-DB", "https://www.exploit-db.com/"]
    ]],
    ["Frameworks & Platforms", [
      ["MITRE ATT&CK", "https://attack.mitre.org/"],
      ["MISP", "https://www.misp-project.org/", "T"]
    ]],
    ["Ransomware Tracking", [
      ["ransomware.live", "https://www.ransomware.live/"]
    ]]
  ]],
  ["Malware Analysis", [
    ["VirusTotal", "https://www.virustotal.com/"],
    ["Hybrid Analysis", "https://www.hybrid-analysis.com/"],
    ["ANY.RUN", "https://any.run/", "R"],
    ["Triage", "https://tria.ge/", "R"],
    ["Joe Sandbox", "https://www.joesandbox.com/", "R"],
    ["MalwareBazaar", "https://bazaar.abuse.ch/"]
  ]],
  ["Dark Web", [
    ["Tor Project", "https://www.torproject.org/"],
    ["Ahmia (onion search)", "https://ahmia.fi/"],
    ["Tor Metrics", "https://metrics.torproject.org/"]
  ]],
  ["Digital Currency", [
    ["Explorers", [
      ["Blockchair", "https://blockchair.com/"],
      ["mempool.space", "https://mempool.space/"],
      ["Etherscan", "https://etherscan.io/"],
      ["Solscan", "https://solscan.io/"],
      ["Tronscan", "https://tronscan.org/"]
    ]],
    ["Attribution & Tracing", [
      ["WalletExplorer", "https://www.walletexplorer.com/"],
      ["Arkham Intelligence", "https://intel.arkm.com/", "R"],
      ["Breadcrumbs", "https://www.breadcrumbs.app/"],
      ["Chainabuse", "https://www.chainabuse.com/"]
    ]]
  ]],
  ["Metadata", [
    ["Jeffrey's Image Metadata Viewer", "https://exif.regex.info/exif.cgi"],
    ["Jimpl", "https://jimpl.com/"],
    ["ExifTool", "https://exiftool.org/", "T"],
    ["FOCA", "https://github.com/ElevenPaths/FOCA", "T"]
  ]],
  ["Encoding & Decoding", [
    ["CyberChef", "https://gchq.github.io/CyberChef/"],
    ["dCode", "https://www.dcode.fr/"],
    ["Base64 Decode", "https://www.base64decode.org/"],
    ["Epoch Converter", "https://www.epochconverter.com/"],
    ["Unfurl (URL parser)", "https://dfir.blog/unfurl/"]
  ]],
  ["Frameworks & Suites", [
    ["SpiderFoot", "https://github.com/smicallef/spiderfoot", "T"],
    ["Recon-ng", "https://github.com/lanmaster53/recon-ng", "T"],
    ["Maltego", "https://www.maltego.com/", "R"],
    ["Hunchly", "https://www.hunch.ly/", "R"]
  ]],
  ["OpSec", [
    ["Tails", "https://tails.net/"],
    ["Privacy Guides", "https://www.privacyguides.org/"],
    ["EFF Surveillance Self-Defense", "https://ssd.eff.org/"],
    ["Cover Your Tracks", "https://coveryourtracks.eff.org/"],
    ["BrowserLeaks", "https://browserleaks.com/"]
  ]],
  ["Training & CTF", [
    ["Bellingcat Toolkit", "https://bellingcat.gitbook.io/toolkit"],
    ["Trace Labs", "https://www.tracelabs.org/"],
    ["OSINT Dojo", "https://www.osintdojo.com/"],
    ["TryHackMe", "https://tryhackme.com/", "R"],
    ["Awesome OSINT", "https://github.com/jivoi/awesome-osint"]
  ]]
]];
