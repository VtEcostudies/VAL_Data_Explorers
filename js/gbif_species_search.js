//import { SamePage } from "./gbif_species_results.js";
import { getSite } from '../../VAL_Web_Utilities/js/gbifDataConfig.js';
const pageUrl = new URL(document.URL);
var siteName = await getSite(pageUrl);

const eleTxt = document.getElementById("species_search");
const eleBut = document.getElementById("species_search_button");
var gbifApi = "https://api.gbif.org/v1";
var resultsUrl = "";

//get atlas configuration and startup
import(`../../VAL_Web_Utilities/js/gbifDataConfig.js?siteName=${siteName}`)
  .then(fCfg => {
    console.log('gbif_species_search | siteName:', siteName);
    startUp(fCfg);
  })
  .catch(err => {console.log('gbif_species_search=>import siteConfig ERROR', err)})

/*
  https://api.gbif.org/v1/species?name=Turdus%20migratorius
  Lists name usages across all or some checklists that share the exact same canonical name, i.e. without authorship.

  https://api.gbif.org/v1/species/search?q=Turdus%20migratorius
  Full text search of name usages covering the scientific and vernacular name, the species description,
  distribution and the entire classification across all name usages of all or some checklists. Results
  are ordered by relevance as this search usually returns a lot of results.

  https://api.gbif.org/v1/species/suggest?datasetKey=d7dddbf4-2cf0-4f39-9b2a-bb099caae36c&q=Turdus%20migratorius
  A quick and simple autocomplete service that returns up to 20 name usages by doing prefix matching against
  the scientific name. Results are ordered by relevance.

  searchTerm must be &-delimited key=value search params like 'higherTaxonKey=1234&rank=FAMILY'
  qField is what to compare the searchTerm to: (SCIENTIFIC, VERNACULAR, DESCRIPTION)
  otherParms must be in the form '&key=value&key=value&...'

*/
export async function speciesSearch(dataConfig, searchTerm="", offset=0, limit=20, qField='', otherParms='') {
  console.log('gbif_species_search=>speciesSearch | dataConfig:', dataConfig);

  let s = searchTerm.split("&"); //allow searchTerm inline query params delimited by &
  for (var i=1; i<s.length; i++) {otherParms += "&" + s[i];}
  searchTerm = s[0]; //arbitrarily assign the q= search param to the first term in the list

  let reqHost = gbifApi;
  let reqRoute = "/species/search";
  let reqQuery = searchTerm ? `?q=${searchTerm}&` : '?';
  let reqFilter = dataConfig.speciesFilter; //can be a species datasetKey, a list of taxa, or something else
  /*
    A sub-atlas's speciesFilter carries higherTaxonKeys (see subAtlas in gbifDataConfig.js). GBIF ORs repeated
    higherTaxonKeys, so a drill-down's own higherTaxonKey would come back as the whole sub-atlas. A caller's
    higherTaxonKey is always narrower, so it replaces the filter's.
  */
  if (otherParms.includes('higherTaxonKey=')) {
    reqFilter = reqFilter.split('&').filter(ele => !ele.startsWith('higherTaxonKey=')).join('&');
  }
  let reqQfield = `&qField=${qField}`; //compare the searchTerm to just this field (SCIENTIFIC, VERNACULAR, DESCRIPTION)
  let reqSize = `&offset=${offset}&limit=${limit}`;
  let url = reqHost+reqRoute+reqQuery+reqFilter+reqQfield+otherParms+reqSize;
  let enc = encodeURI(url);

  console.log(`speciesSearch(${searchTerm})`, enc);

  try {
    let res = await fetch(enc);
    let json = await res.json();
    json.query = enc;
    console.log(`speciesSearch(${searchTerm}) RESULT:`, json);
    return json;
  } catch (err) {
    err.query = enc;
    console.error(`speciesSearch(${searchTerm}) ERROR:`, err);
    //return Promise.reject(err);
    throw err
  }
}

/*
  Fetch every page of a species search and return one result shaped like speciesSearch's:
  {count, results, endOfRecords}. GBIF serves at most 1000 records per request, so a checklist
  larger than that (VT Fungi has 4,262 species) must be paged. The first page gives the count;
  the remaining pages are then fetched together rather than one after another.
*/
export async function speciesSearchAll(dataConfig, searchTerm="", qField='', otherParms='', pageSize=1000) {
  pageSize = Math.min(Math.max(Number(pageSize) || 1000, 1), 1000);
  let first = await speciesSearch(dataConfig, searchTerm, 0, pageSize, qField, otherParms);
  let all = {count: first.count, query: first.query, results: first.results ?? [], endOfRecords: true};
  let offsets = [];
  for (let off = pageSize; off < (first.count ?? 0) && !first.endOfRecords; off += pageSize) {offsets.push(off);}
  let pages = await Promise.all(offsets.map(off => speciesSearch(dataConfig, searchTerm, off, pageSize, qField, otherParms)));
  for (const page of pages) {all.results = all.results.concat(page.results ?? []);}
  return all;
}

/*
  Fetch a checklist dataset's name usages in bulk and return a Map of key => usage. The objects are the
  same as /species/{key} returns, so a long list can look its rows up here instead of making one
  request per row - that request is the only way to get a usage's remarks (conservation ranks), which
  /species/search does not return.
  /species?datasetKey= pages only reach the first 10,000 usages: requests past offset 10,000 hang
  (an Elasticsearch result-window limit). Usages beyond that are simply missing from the Map, and
  callers fall back to /species/{key} for them. Returns an empty Map on any failure.
*/
const USAGE_WINDOW = 10000;
export async function datasetUsageMap(datasetKey) {
  let map = new Map();
  if (!datasetKey) {return map;}
  try {
    let cnt = await fetch(`${gbifApi}/species/search?datasetKey=${datasetKey}&limit=0`).then(r => r.json());
    let total = Math.min(cnt.count ?? 0, USAGE_WINDOW);
    let offsets = [];
    for (let off = 0; off < total; off += 1000) {offsets.push(off);}
    let pages = await Promise.all(offsets.map(off =>
      //a page that stalls must not hold up the list - its rows fall back to /species/{key}
      fetch(`${gbifApi}/species?datasetKey=${datasetKey}&offset=${off}&limit=${Math.min(1000, USAGE_WINDOW-off)}`, {signal: AbortSignal.timeout(30000)})
        .then(r => r.ok ? r.json() : {results: []})
        .catch(err => {console.log('datasetUsageMap page ERROR', off, err); return {results: []};})
    ));
    for (const page of pages) {for (const usage of page.results ?? []) {map.set(usage.key, usage);}}
  } catch (err) {console.log('datasetUsageMap ERROR', err);}
  console.log(`datasetUsageMap(${datasetKey}) loaded ${map.size} usages`);
  return map;
}

export async function verbatimSpecies(taxonKey) {
  let reqHost = gbifApi;
  let reqRoute = `/species/${taxonKey}/verbatim`;
  let url = reqHost+reqRoute
  let enc = encodeURI(url);

  //console.log(`verbatimSpecies(${taxonKey})`, enc);

  try {
    let res = await fetch(enc);
    if (res.ok) {
      let json = await res.json();
      json.query = enc;
      //console.log(`verbatimSpecies(${taxonKey}) RESULT:`, json);
      return json;
    } else {
      console.log(`verbatimSpecies(${gbifNubKey}) BAD RESULT:`, res);
      return null;
    }
  } catch (err) {
    err.query = enc;
    console.error(`verbatimSpecies(${taxonKey}) ERROR:`, err);
    //throw err
    return null;
  }
}

export async function iucnSpecies(gbifNubKey) {
  let reqHost = gbifApi;
  let reqRoute = `/species/${gbifNubKey}/iucnRedListCategory`;
  let url = reqHost+reqRoute
  let enc = encodeURI(url);

  //console.log(`iucnSpecies(${gbifNubKey})`, enc);

  try {
    let res = await fetch(enc);
    if (res.ok) {
      let json = await res.json();
      json.query = enc;
      //console.log(`iucnSpecies(${gbifNubKey}) RESULT JSON:`, json);
      return json;
    } else {
      console.log(`iucnSpecies(${gbifNubKey}) BAD RESULT:`, res);
      return null;
    }
  } catch (err) {
    err.query = enc;
    console.error(`iucnSpecies(${gbifNubKey}) ERROR:`, err);
    //throw err
    return null;
  }
}

//this copied and simplified from gbif_species_results.js to fix bug with circular dependencies
function SpeciesPage(qParm) {
  window.location.assign(`${resultsUrl}?siteName=${siteName}&q=${qParm}`);
}

/*
  Add listeners to activate search results of search text on Enter key.
*/
function addListeners() {

  if (eleTxt) {
      eleTxt.addEventListener("keypress", function(e) {
          if ("Enter" == e.key) {
            SpeciesPage(eleTxt.value);
          }
      });
  }
  if (eleBut && eleTxt) {
      eleBut.addEventListener("mouseup", function(e) {
        SpeciesPage(eleTxt.value);
      });
  }
}

function startUp(fCfg) {
  resultsUrl = fCfg.dataConfig.resultsUrl;
  addListeners();
}