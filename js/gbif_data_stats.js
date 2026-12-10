import { siteConfig, siteNames } from './gbifSiteConfig.js'; //in html must declare this as module eg. <script type="module" src="js/gbif_data_config.js"></script>
import { speciesSearch } from './gbif_species_search.js';
import { getAggOccCounts } from '../../VAL_Web_Utilities/js/gbifOccFacetCounts.js';
import { gbifFetchJson } from '../../VAL_Web_Utilities/js/gbifFetch.js';
import { getStoredData, setStoredData } from '../../VAL_Web_Utilities/js/storedData.js';
import { getGbifRecordedBy, getInatObserverStats, getEbirdUsers, getEbutterflyUsers } from '../../VAL_Web_Utilities/js/fetchObservers.js';

let siteName = siteConfig.siteName;
console.log('gbif_data_stats.js retrieved gbifSiteConfig.siteName', siteName);

const metaUrl = new URL(import.meta.url); //lower case '.url' is a property
const metaSite = metaUrl.searchParams.get('siteName'); //calling modules do this: import { dataConfig } from '../VAL_Web_Utilities/js/gbifDataConfig.js?siteName=val'
//Get siteName meta param and set localStorage siteName here
if (metaSite) {
  siteName = metaSite;
  console.log('gbif_data_stats.js called by module metaParam with siteName', metaSite);
  setStoredData('siteName', false, false, siteName);
}

const storSite = await getStoredData('siteName', '', '');
if (storSite) {siteName = storSite; console.log('gbif_data_stats.js retrieved localStorage siteName', storSite);}

const objUrlParams = new URLSearchParams(window.location.search);
const httpSite = objUrlParams.get('siteName');
//Get siteName query param and set localStorage siteName here
if (siteNames.includes(httpSite)) {
  siteName = httpSite;
  console.log('gbif_data_stats.js called with http param siteName', httpSite);
  setStoredData('siteName', false, false, siteName);
}

let homeUrl;

let eleCountOccs = document.getElementById("count-occurrences");
let eleCountDset = document.getElementById("count-datasets");
let eleCountImgs = document.getElementById("count-images");
let eleCountSpcs = document.getElementById('count-species');
let eleCountPubs = document.getElementById("count-publishers");
let eleCountCite = document.getElementById("count-citations");
let eleCountObsv = document.getElementById('count-observers');  //not fully defined. initially, iNat count
let eleCountCntb = document.getElementById('count-contributors'); //used to count GBIF recordedBy

import(`../../VAL_Web_Utilities/js/gbifDataConfig.js?siteName=${siteName}`)
  .then(fileConfig => {
    console.log('gbif_data_stats | siteName:', siteName, 'dataConfig:', fileConfig.dataConfig);
    startUp(fileConfig);
  })

var nFmt = new Intl.NumberFormat(); //use this to format numbers by locale... automagically?
/*
    A count can be genuinely unavailable - GBIF rate-limits us, or one sub-query of a sum failed.
    nFmt.format would render undefined as "NaN" and null as "0": one alarming, the other quietly
    wrong. Show an em-dash instead, so an absent number never reads as a real one.
*/
const fmtCnt = n => Number.isFinite(n) ? nFmt.format(n) : '\u2014';
//How many distinct values a facet holds. GBIF pages a facet only so far (see gbifOccQuery.js), so past that the
//number is a floor, shown as such rather than as an exact count. A refused query (total null) holds only what the
//other queries returned - a number too low to show - so it shows as unavailable.
const fmtKeys = agg => Number.isFinite(agg.total) ? `${nFmt.format(Object.keys(agg.objOcc).length)}${false === agg.complete ? '+' : ''}` : '—';

function occStats(fileConfig) {
  var elem = eleCountOccs;
  let occs = getAggOccCounts(fileConfig, false, []); //get just top-level all-taxon agg occ counts w/o taxon-breakout
  if (elem) {
    occs.then(occs => {
      elem.innerHTML = fmtCnt(occs.total);
    }).catch(err =>{
      elem.innerHTML = `<a title="${err.message}" href="${JSON.stringify(err.arrQry)}">(Error)</a>`;
    })
  }
}
/*
This occurrence facet query isn't filtered by rank and status. It's a backup species stats query used when the siteConfig
does not contain a speciesFilter. See speciesStats function which is used when the dataConfig.speciesFilter is defined.
*/
function occSpeciesStats(fileConfig) {
  var elem = eleCountOccs;
  if (elem) {
    let spcs = getAggOccCounts(fileConfig, false, ['scientificName'], 'facetMincount=1&facetLimit=1199999');
    spcs.then(spcs => {
      elem.innerHTML = fmtKeys(spcs);
    }).catch(err =>{
      elem.innerHTML = `<a title="${err.message}" href="${JSON.stringify(err.arrQry)}">(Error)</a>`;
    })
  }
}
function occDatasetStats(fileConfig) {
  var elem = eleCountDset;
  if (elem) {
    let dsts = getAggOccCounts(fileConfig, false, ['datasetKey'], 'facetMincount=1&facetLimit=1199999');
    dsts.then(dsts => {
      elem.innerHTML = fmtKeys(dsts);
    }).catch(err =>{
      elem.innerHTML = `<a title="${err.message}" href="${JSON.stringify(err.arrQry)}">(Error)</a>`;
    })
  }
}
function occImageStats(fileConfig) {
  var elem = eleCountImgs;
  if (elem) {
    let imgs = getAggOccCounts(fileConfig, false, ['mediaType'], 'facetMincount=1&facetLimit=1199999');
    imgs.then(imgs => {
      console.log(`gbif_data_stats.js=>occImageStats=>getAccOccCounts('mediaType')`, imgs);
      //A refused query (total null) leaves objOcc holding only the other queries' images - too few to show.
      elem.innerHTML = Number.isFinite(imgs.total) ? fmtCnt(imgs.objOcc.StillImage ?? 0) : '\u2014';
    }).catch(err =>{
      elem.innerHTML = `<a title="${err.message}" href="${JSON.stringify(err.arrQry)}">(Error)</a>`;
    })
  }
}
function occPublisherStats(fileConfig) {
  var elem = eleCountPubs;
  if (elem) {
    let pbls = getAggOccCounts(fileConfig, false, ['publishingOrg'], 'facetMincount=1&facetLimit=1199999');
    pbls.then(pbls => {
      elem.innerHTML = fmtKeys(pbls);
    }).catch(err =>{
      elem.innerHTML = `<a title="${err.message}" href="${JSON.stringify(err.arrQry)}">(Error)</a>`;
    })
  }
}
/*
  Get a count of accepted species and set speciesCount html element value
  Using speciesSearch, count rank=SPECIES & status=ACCEPTED
*/
async function speciesStats(dataConfig, reqQuery="") {
  let elem = eleCountSpcs;
  if (elem) {
    reqQuery += `&rank=SPECIES&status=ACCEPTED`;
    let spcs = speciesSearch(dataConfig, reqQuery, 0, 0);
    spcs.then(spcs => {
      elem.innerHTML = fmtCnt(spcs.count);
    }).catch(err => {
      elem.innerHTML = `<a title="${err.message}" href="${err.query}">(Error)</a>`;
    })
  }
}

/*
  Load observer stats. This idea was partly implemented and abandoned in favor of
  just entering a WP-editable number on the WordPress site.

  See contributor Stats.
*/
async function observerStats(dataConfig) {
  let elem = eleCountObsv;
  if (elem) {
    if (dataConfig.inatPlaceId) {
      let inat = await getInatObserverStats(dataConfig.inatPlaceId);
      elem.innerHTML += ` ${fmtCnt(inat.total)} (iNat)`;
    } else {elem.innerHTML = 'N/A';}
    //let eBrd = await getEbirdUsers();
    //let eBut = await getEbutterflyUsers();
    //elem.innerHTML += ` ${nFmt.format(eBrd.count)} (eBird)`;
    //elem.innerHTML += ` ${nFmt.format(eBut.count)} (eButterfly)`;
  } else {
    console.log(`observerStats HTML element id="${elem}" NOT found.`)
  }
}

/*
  Load contributor stats, which initially is just a GBIF facet-count on the recordedBy field.
*/
async function contributorStats(fileConfig) {
  let elem = eleCountCntb;
  if (elem) {
    let ctrb = getAggOccCounts(fileConfig, false, ['recordedBy'], 'facetMincount=1&facetLimit=1199999');
    ctrb.then(ctrb => {
      elem.innerHTML = fmtKeys(ctrb);
    }).catch(err =>{
      elem.innerHTML = `<a title="${err.message}" href="${JSON.stringify(err.arrQry)}">(Error)</a>`;
    })
  } else {
    console.log(`contributor Stats HTML element id="${elem}" NOT found.`)
  }
}

export async function publisherStats(dataConfig) {

  let elem = eleCountCite;

  let publOrgKey = dataConfig.publishingOrgKey;
  
  let reqHost = dataConfig.gbifApi;
  let reqRoute = "/literature/search";
  let reqQuery = `?contentType=literature`;
  let reqFilter = `&publishingOrganizationKey=${publOrgKey}`;
  let url = reqHost+reqRoute+reqQuery+reqFilter;
  let enc = encodeURI(url);

  console.log(`publisherStats(${publOrgKey})`, enc);

  try {
    //via gbifFetchJson so a 429 is retried rather than read as data
    let json = await gbifFetchJson(enc);
    json.query = enc;
    console.log(`publisherStats(${publOrgKey}) RESULT:`, json);
    if (elem) {
      elem.innerHTML = fmtCnt(json.count);
    } else {
      console.log('HTML element id="count-publishers" NOT found.')
    }
    return json;
  } catch (err) {
    err.query = enc;
    console.error(`publisherStats(${publOrgKey}) ERROR:`, err);
    throw err
  }
}

window.onload = function() {

    console.log('window.onload()');

    //page reloads (F5) don't get xhttpBeg event - set loading class onload...
    if (document.getElementById("modal_vce_loading")) {
      var d = document.getElementById("modal_vce_loading");
      if (d) d.className = "vce_modal vce_loading";
    }

    document.addEventListener("xhttpBeg", function() {
      if (document.getElementById("modal_vce_loading")) {
        var d = document.getElementById("modal_vce_loading");
        if (d) d.className = "vce_modal vce_loading";
        console.log(`got xhttpBeg: ${d.className}`);
      }
    });

    document.addEventListener("xhttpEnd", function() {
      if (document.getElementById("modal_vce_loading")) {
        var d = document.getElementById("modal_vce_loading");
        if (d) d.className = "vce_modal";
        console.log(`got xhttpEnd: ${d.className}`);
      }
    });
};

function setSite(site) {
  console.log('setSite', site);
  setStoredData('siteName', '', '', site);
  window.location.href = homeUrl;
}

// Add listeners to handle clicks on stats items
function addListeners(dataConfig) {

  let eleSite = document.getElementById("siteSelect")

  //if (eleSite && siteName) {eleSite.style.visibility = "hidden";} if (eleSite && !siteName) {
  if (eleSite) { //siteNames drop-down list
    console.log('siteNames before loop', eleSite.innerHTML);
    eleSite.innerHTML = '';
    siteNames.forEach(site => {
      eleSite.innerHTML += `<option value=${site} ${siteName==site ? "selected=" : ""} id="option-${site}">${site}</option>`;
      console.log('siteName', site);
    })
    eleSite.onchange = (ev) => {
      let val = eleSite.options[eleSite.selectedIndex].value;
      let txt = eleSite.options[eleSite.selectedIndex].text;
      console.log('value', val, 'text', txt, 'index', eleSite.selectedIndex);
      setSite(val);
    }
  }
/*
  // Respond to mouse click on Occurrence Stats button
  if (document.getElementById("stats-records")) {
      document.getElementById("stats-records").addEventListener("mouseup", function(e) {
        if (0 == e.button) {
          window.location.assign(`${dataConfig.explorerUrl}?view=MAP`);
        }
      });
  }

  // Respond to mouse click on Species Stats button 
  if (document.getElementById("stats-species")) {
      document.getElementById("stats-species").addEventListener("mouseup", function(e) {
        if (0 == e.button) {
          window.location.assign(`${dataConfig.resultsUrl}?siteName=${siteName}`);
        }
      });
  }

  // Respond to mouse click on Datasets Stats button 
  if (document.getElementById("stats-datasets")) {
      document.getElementById("stats-datasets").addEventListener("mouseup", function(e) {
        if (0 == e.button) {
          window.location.assign(`${dataConfig.explorerUrl}?siteName=${siteName}&view=DATASETS`);
        }
      });
  }

  // Respond to mouse click on Images Stats button 
  if (document.getElementById("stats-images")) {
    document.getElementById("stats-images").addEventListener("mouseup", function(e) {
      if (0 == e.button) {
        window.location.assign(`${dataConfig.explorerUrl}?siteName=${siteName}&view=GALLERY`);
      }
    });
  }

  // Respond to mouse click on Citations Stats button
  if (document.getElementById("stats-citations")) {
      document.getElementById("stats-citations").addEventListener("mouseup", function(e) {
        if (0 == e.button) {
          window.location.assign(`${dataConfig.literatUrl}?siteName=${siteName}`);
          }
        });
  }

  // Respond to mouse click on Publisher Stats button
  if (document.getElementById("stats-publishers")) {
    document.getElementById("stats-publishers").addEventListener("mouseup", function(e) {
      if (0 == e.button) {
        window.location.assign(`${dataConfig.publishUrl}?siteName=${siteName}`);
      }
    });
  }
*/
}

function changeStyle(selectorText='page-template-page-species-explorer', property='background-image', value='url(../images/vermont-panorama-large.jpg)')
{
    var theRules = new Array();
    if (document.styleSheets[0].cssRules) {
        theRules = document.styleSheets[0].cssRules;
        console.log('theRules', theRules);
      } 
    else if (document.styleSheets[0].rules) {
        theRules = document.styleSheets[0].rules;
        console.log('theRules', theRules);
    } else {
      console.log('noTheRules', document.styleSheets[0]);
    }
    for (const n in theRules)
    {
        if (theRules[n].selectorText == selectorText)   {
            //theRules[n].style.color = 'blue';
            theRules[n].style[property] = value;
        }
    }
}
/*
  There are 2 sets of html elements to manipulate on the home page, 
  counts and links. Here we set the links' hrefs.
*/
function setContext(dataConfig) {
  //Attempt to change background image for atlas
  let eleSection = document.getElementsByClassName('hero');
  let eleBody = document.getElementsByTagName('body')[0];
  if (eleBody) {
    console.log('background element', eleBody);
    //eleBody.style.backgroundImage=`url(${dataConfig.backgroundImageUrl.default})`;
    //eleBody.classList.remove('page-template-page-species-explorer')
    //NOTE: changeStyle causes cross-origin stylesheet error in Wordpress
    //changeStyle('.page-template-page-species-explorer .hero', 'background-image', dataConfig.backgroundImageUrl.default);
  }
  let homeTitle = document.getElementById("home-title")
  let linkOccs = document.getElementById("stats-records");
  let linkDset = document.getElementById("stats-datasets");
  let linkImgs = document.getElementById("stats-images");
  let linkSpcs = document.getElementById("stats-species");
  let linkCite = document.getElementById("stats-citations");
  let linkPubl = document.getElementById("stats-publishers");
  if (homeTitle) {
    homeTitle.innerText = dataConfig.atlasName;
  }
  if (linkOccs) {
    linkOccs.href = dataConfig.exploreUrl + `?siteName=${siteName}&view=MAP`;
  }
  if (linkDset) {
    linkDset.href = dataConfig.exploreUrl + `?siteName=${siteName}&view=DATASETS`;
  }
  if (linkImgs) {
    linkImgs.href = dataConfig.exploreUrl + `?siteName=${siteName}&view=GALLERY`;
  }
  if (linkSpcs) {
    linkSpcs.href = dataConfig.resultsUrl + `?siteName=${siteName}`;
  }
  if (linkCite) {
    //linkCite.href = dataConfig.literatUrl + `?siteName=${siteName}`; //this is now defined manually in WordPress
  }
  if (linkPubl) {
    linkPubl.href = dataConfig.publishUrl + `?siteName=${siteName}`;
  }
}

function startUp(fileConfig) {
  let dataConfig = fileConfig.dataConfig;
  homeUrl = fileConfig.dataConfig.homeUrl;

  setContext(dataConfig);
  occStats(fileConfig);
  occDatasetStats(fileConfig); //only way to get dataset stats is from occs
  occImageStats(fileConfig);

  if (dataConfig.speciesFilter) {
    speciesStats(dataConfig); //species-counts based on config file speciesFilter
  } else {
    occSpeciesStats(fileConfig); //backup query of all unique scientificNames from occurrences
  }

  //things to do on vtatlasoflife.org but not on val.vtecostudies.org
  if ('val.vtecostudies.org' != dataConfig.hostUrl) {
    if (dataConfig.publishingOrgKey) {
      publisherStats(dataConfig);
    } else {
      //occPublisherStats(fileConfig); //this would appear to be a count of publishers for the occurrence data-scope
      if (eleCountCite) {eleCountCite.innerHTML = '0';}
    }
  }
  //observerStats(dataConfig); //this gets iNat observers?
  contributorStats(fileConfig);
  addListeners(dataConfig);
}