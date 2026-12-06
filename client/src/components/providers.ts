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
// verification by AVIRA. Facts and links were reviewed on 2026-12-06.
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
];
