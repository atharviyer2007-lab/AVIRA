export type PublicProvider = {
  name: string;
  summary: string;
  coverage: string;
  services: string;
  sourceLabel: string;
  sourceUrl: string;
  locatorLabel: string;
  locatorUrl: string;
  searchable: string[];
};

// Public directory information only. These providers are not AVIRA partners,
// and the directory does not imply price, availability, booking, or accreditation
// verification by AVIRA. The first four entries were reviewed on 2026-12-06; Apollo
// Diagnostics, Suburban Diagnostics and Vijaya Diagnostic Centre were checked against
// their official websites on 2026-12-07. Re-verify links and wording before each release.
export const publicProviders: PublicProvider[] = [
  {
    name: "Dr Lal PathLabs",
    summary: "Indian diagnostic network offering pathology testing and patient service centres.",
    coverage: "Pan-India network; use the official locator for the current centre list.",
    services: "Routine blood tests, pathology tests, health packages, home collection and specialised diagnostics are described on the provider site.",
    sourceLabel: "Official provider overview",
    sourceUrl: "https://www.lalpathlabs.com/",
    locatorLabel: "Official centre locator",
    locatorUrl: "https://labs.lalpathlabs.com/",
    searchable: ["dr lal pathlabs", "lal pathlabs", "delhi", "mumbai", "pune", "bengaluru", "chennai", "hyderabad", "kolkata", "ahmedabad", "blood", "pathology", "home collection"],
  },
  {
    name: "Metropolis Healthcare",
    summary: "Diagnostic network with pathology, molecular, genomics and specialised testing services.",
    coverage: "The official lab directory lists centres across many Indian cities and towns.",
    services: "Routine, specialised and super-specialised diagnostics, including pathology, molecular diagnostics, genomics and women and child health services.",
    sourceLabel: "Official lab directory",
    sourceUrl: "https://www.metropolisindia.com/labs",
    locatorLabel: "Search official centres",
    locatorUrl: "https://www.metropolisindia.com/labs",
    searchable: ["metropolis", "mumbai", "pune", "kolkata", "delhi", "bengaluru", "chennai", "hyderabad", "pathology", "molecular", "genomics", "women", "child"],
  },
  {
    name: "Thyrocare",
    summary: "Diagnostic and preventive-healthcare provider with a nationwide laboratory network.",
    coverage: "The official site lists presence across numerous Indian cities and provides a location search.",
    services: "Preventive health profiles, pathology testing, diagnostic packages, home sample collection and digital report delivery are described on the provider site.",
    sourceLabel: "Official company profile",
    sourceUrl: "https://www.thyrocare.com/about/company",
    locatorLabel: "Official locations",
    locatorUrl: "https://www.thyrocare.com/location",
    searchable: ["thyrocare", "agra", "ahmedabad", "bengaluru", "bhopal", "chennai", "delhi", "hyderabad", "jaipur", "kolkata", "mumbai", "pune", "surat", "diagnostic", "preventive"],
  },
  {
    name: "Agilus Diagnostics",
    summary: "Pan-India diagnostic network, formerly known as SRL Diagnostics.",
    coverage: "The official profile describes coverage across Indian states, union territories, towns and cities.",
    services: "Routine and specialised pathology, molecular diagnostics, genetics, radiology and other diagnostic services are described on the provider site.",
    sourceLabel: "Official company profile",
    sourceUrl: "https://agilusdiagnostics.com/about-us",
    locatorLabel: "Official nearest-lab search",
    locatorUrl: "https://agilusdiagnostics.com/nearest-lab",
    searchable: ["agilus", "srl", "india", "delhi", "mumbai", "bengaluru", "chennai", "kolkata", "pathology", "molecular", "genetics", "radiology"],
  },
  {
    name: "Apollo Diagnostics",
    summary: "Diagnostics arm of Apollo Health and Lifestyle Limited, part of the Apollo Hospitals Group.",
    coverage: "The official site lists a nearest-centre finder with city pages including Delhi, Mumbai, Pune, Bengaluru, Chennai, Hyderabad, Kolkata, Ahmedabad and others.",
    services: "Pathology tests, health check packages (including packages by age band for women), home sample collection and online report download are described on the provider site.",
    sourceLabel: "Official about page",
    sourceUrl: "https://apollodiagnostics.in/about-us",
    locatorLabel: "Official nearest-centre finder",
    locatorUrl: "https://apollodiagnostics.in/find-nearest-centre",
    searchable: ["apollo diagnostics", "apollo", "delhi", "hyderabad", "mumbai", "chennai", "bengaluru", "bangalore", "pune", "kolkata", "jaipur", "ahmedabad", "gurgaon", "noida", "lucknow", "madurai", "guwahati", "amritsar", "pathology", "home collection", "health check"],
  },
  {
    name: "Suburban Diagnostics",
    summary: "Mumbai-founded diagnostics chain operating in western India.",
    coverage: "The official site describes centres across cities in West India and hospital laboratories in Mumbai and Pune; use the official centre locator for current centres.",
    services: "Pathology, cardiology and radiology tests, health check-up packages, home healthcare (sample collection at home), hospital lab management and corporate wellness are described on the provider site.",
    sourceLabel: "Official about page",
    sourceUrl: "https://www.suburbandiagnostics.com/about-us",
    locatorLabel: "Official centre locator",
    locatorUrl: "https://www.suburbandiagnostics.com/centre-locator",
    searchable: ["suburban diagnostics", "suburban", "mumbai", "pune", "maharashtra", "west india", "pathology", "radiology", "cardiology", "home collection", "health check"],
  },
  {
    name: "Vijaya Diagnostic Centre",
    summary: "Integrated pathology and radiology diagnostic chain with a strong presence in southern India.",
    coverage: "The official site points to a Centre Locator on its homepage to find centres by city.",
    services: "Pathology and radiology testing, preventive health check-up packages for different age groups, and home sample collection or test booking through its app are described on the provider site.",
    sourceLabel: "Official website",
    sourceUrl: "https://vijayadiagnostic.com",
    locatorLabel: "Official site (Centre Locator on homepage)",
    locatorUrl: "https://vijayadiagnostic.com",
    searchable: ["vijaya diagnostic", "vijaya", "hyderabad", "telangana", "south india", "pathology", "radiology", "health check"],
  },
];
