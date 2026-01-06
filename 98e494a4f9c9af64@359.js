function _1(md){return(
md`# California Fire and Hydrant Visualization`
)}

function _Plot(require){return(
require("@observablehq/plot")
)}

function _d3(require){return(
require("d3")
)}

function _topojson(require){return(
require("topojson-client")
)}

function _california(d3){return(
d3.json(
  "https://raw.githubusercontent.com/codeforamerica/click_that_hood/master/public/data/california-counties.geojson"
)
)}

async function _fireData(FileAttachment)
{
  const data = await FileAttachment("fire_data_cleaned-1.csv").csv({
    typed: true
  });
  return data;
}


function _hydrantData(FileAttachment){return(
FileAttachment("california_fire_hydrants_with_latlong.csv").csv({
  typed: true
})
)}

function _webMercatorToLatLon()
{
  // Convert Web Mercator coordinates to latitude/longitude
  function webMercatorToLatLon(x, y) {
    const earthRadius = 6378137; // Earth's radius in meters

    // Convert x coordinate to longitude
    const lon = (x * 180) / (Math.PI * earthRadius);

    // Convert y coordinate to latitude
    const latRad = Math.PI / 2 - 2 * Math.atan(Math.exp(-y / earthRadius));
    const lat = (latRad * 180) / Math.PI;

    return [lon, lat];
  }

  return webMercatorToLatLon;
}


function _filteredFireData(selectedYear,fireData)
{
  if (selectedYear === "All Years") {
    return fireData;
  } else {
    return fireData.filter((d) => d.YEAR === +selectedYear);
  }
}


function _filteredHydrantData(hydrantData,selectedCounty)
{
  let filtered = hydrantData;

  if (selectedCounty !== "All Counties") {
    filtered = filtered.filter((d) => d.county === selectedCounty);
  }

  // Return all hydrants without sampling
  return filtered;
}


function _parsedHydrantData(filteredHydrantData)
{
  return filteredHydrantData
    .map((d) => {
      const copy = { ...d };

      if (d.geometry && d.geometry.startsWith("POINT")) {
        // Parse POINT(lon lat) format
        const match = d.geometry.match(/POINT\(([^ ]+) ([^)]+)\)/);
        if (match) {
          copy.longitude = +match[1];
          copy.latitude = +match[2];
        }
      }

      return copy;
    })
    .filter((d) => d.longitude && d.latitude);
}


function _selectedCounty(california,html)
{
  const counties = [
    "All Counties",
    ...new Set(california.features.map((f) => f.properties.name))
  ].sort();

  const form = html`<form style="font: 14px var(--sans-serif)">
    <label><b>County: </b>
      <select name="county">
        ${counties.map((county) => {
          const option = html`<option>`;
          option.textContent = county;
          if (county === "All Counties") option.selected = true;
          return option;
        })}
      </select>
    </label>
  </form>`;

  form.value = "All Counties";
  form.oninput = () => (form.value = form.county.value);
  return form;
}


function _selectedYear(fireData,html)
{
  const years = [
    "All Years",
    ...new Set(fireData.map((d) => d.YEAR).filter(Boolean))
  ].sort();

  const form = html`<form style="font: 14px var(--sans-serif)">
    <label><b>Year: </b>
      <select name="year">
        ${years.map((year) => {
          const option = html`<option>`;
          option.textContent = year;
          if (year === "All Years") option.selected = true;
          return option;
        })}
      </select>
    </label>
  </form>`;

  form.value = "All Years";
  form.oninput = () => (form.value = form.year.value);
  return form;
}


function _vizType(html)
{
  const options = ["Fires", "Hydrants", "Both"];
  const form = html`<form style="font: 14px var(--sans-serif)">
    <label><b>Show: </b>
      <select name="type">
        ${options.map((option) =>
          Object.assign(html`<option>`, { textContent: option })
        )}
      </select>
    </label>
  </form>`;

  form.value = "Both";
  form.oninput = () => (form.value = form.type.value);
  return form;
}


function _fireStats(filteredFireData,d3,html,selectedYear)
{
  const stats = {
    totalFires: filteredFireData.length,
    totalAcres: d3.sum(filteredFireData, (d) => d.GIS_ACRES || 0),
    avgAcres: d3.mean(filteredFireData, (d) => d.GIS_ACRES || 0),
    maxAcres: d3.max(filteredFireData, (d) => d.GIS_ACRES || 0),
    causeBreakdown: d3.rollup(
      filteredFireData.filter((d) => d.CAUSE),
      (v) => v.length,
      (d) => d.CAUSE
    )
  };

  return html`
    <div style="font-family: sans-serif; background: #f2f2f2; padding: 1em; border-radius: 4px;">
      <h3>Fire Statistics ${
        selectedYear !== "All Years" ? `(${selectedYear})` : ""
      }</h3>
      <ul>
        <li>Total Fires: ${stats.totalFires}</li>
        <li>Total Acres Burned: ${Math.round(
          stats.totalAcres
        ).toLocaleString()}</li>
        <li>Average Fire Size: ${Math.round(
          stats.avgAcres
        ).toLocaleString()} acres</li>
        <li>Largest Fire: ${Math.round(
          stats.maxAcres
        ).toLocaleString()} acres</li>
      </ul>
    </div>
  `;
}


function _legend(html,vizType)
{
  return html`
    <div style="font-family: sans-serif; margin-top: 1em;">
      ${
        vizType === "Fires" || vizType === "Both"
          ? html`
        <div style="display: flex; align-items: center; margin-bottom: 0.5em;">
          <span style="display: inline-block; width: 12px; height: 12px; background: rgba(255,0,0,0.5); margin-right: 0.5em;"></span>
          <span>Fires (sized by acreage)</span>
        </div>
      `
          : ""
      }
      ${
        vizType === "Hydrants" || vizType === "Both"
          ? html`
        <div style="display: flex; align-items: center; margin-bottom: 0.5em;">
          <span style="display: inline-block; width: 12px; height: 12px; background: rgba(0,0,255,0.3); margin-right: 0.5em;"></span>
          <span>Hydrants</span>
        </div>
      `
          : ""
      }
    </div>
  `;
}


function _mainPlot(california,selectedCounty,Plot,vizType,filteredFireData,parsedHydrantData)
{
  // Get the proper domain for our projection
  let domain = california;
  if (selectedCounty !== "All Counties") {
    const countyFeature = california.features.find(
      (f) => f.properties.name === selectedCounty
    );
    if (countyFeature) domain = countyFeature;
  }

  // Prepare all marks at once
  const marks = [
    Plot.geo(california, {
      fill: (d) =>
        d.properties.name === selectedCounty ? "#d9d9d9" : "#f2f2f2",
      stroke: "#000",
      strokeWidth: 0.5
    })
  ];

  // Add fire data if selected
  if (vizType === "Fires" || vizType === "Both") {
    marks.push(
      Plot.dot(
        filteredFireData.filter((d) => d.longitude && d.latitude),
        {
          x: (d) => d.longitude,
          y: (d) => d.latitude,
          r: (d) => Math.sqrt(d.GIS_ACRES) / 20 || 3,
          fill: "red",
          fillOpacity: 0.5,
          stroke: "#550000",
          strokeWidth: 0.5,
          title: (d) =>
            `${d.FIRE_NAME || "Unnamed"}, ${d.YEAR}, ${d.GIS_ACRES || 0} acres`
        }
      )
    );
  }

  // Add hydrant data if selected
  if (vizType === "Hydrants" || vizType === "Both") {
    // Use all hydrants with a single color
    marks.push(
      Plot.dot(parsedHydrantData, {
        x: "longitude",
        y: "latitude",
        r: vizType === "Both" ? 1.5 : 2, // Smaller dots when showing both for better visibility
        fill: "#1f77b4", // Standard blue color
        fillOpacity: 0.5,
        stroke: vizType === "Both" ? null : "white", // Remove stroke when showing both for performance
        strokeWidth: 0.5,
        title: (d) => {
          let title = `Hydrant`;
          if (d.ref) title += ` ID: ${d.ref}`;
          if (d.county) title += `\nCounty: ${d.county}`;
          if (d.manufacturer) title += `\nManufacturer: ${d.manufacturer}`;
          if (d.colour) title += `\nColour: ${d.colour}`;
          return title;
        }
      })
    );

    // Add a note about the number of hydrants being displayed
    marks.push(
      Plot.text(
        [
          {
            x: domain.bbox ? domain.bbox[0] + 0.1 : -125,
            y: domain.bbox ? domain.bbox[1] + 0.1 : 33
          }
        ],
        {
          text: () =>
            `Displaying ${parsedHydrantData.length.toLocaleString()} hydrants`,
          fontSize: 10,
          fontWeight: "bold",
          dx: 10,
          dy: 20,
          fill: "rgba(0,0,0,0.5)"
        }
      )
    );
  }

  // Create the plot with all marks at once
  return Plot.plot({
    width: 1000,
    height: 625,
    projection: { type: "mercator", domain },
    marks
  });
}


function _firesByCountyAndYear(fireData)
{
  // Create a map to hold county data by year
  const countyYearMap = new Map();
  
  // Create mapping of UNIT_IDs to counties
  const unitToCounty = {
    "BDU": "San Bernardino", 
    "BEU": "San Benito-Monterey",
    "BTU": "Butte",
    "CZU": "San Mateo-Santa Cruz",
    "FKU": "Fresno-Kings",
    "HUU": "Humboldt-Del Norte",
    "LNU": "Sonoma-Lake-Napa",
    "MEU": "Mendocino",
    "MMU": "Madera-Mariposa-Merced",
    "MRN": "Marin",
    "MVU": "San Diego",
    "NEU": "Nevada-Yuba-Placer",
    "RRU": "Riverside",
    "SCU": "Santa Clara",
    "SHU": "Shasta-Trinity",
    "SKU": "Siskiyou",
    "SLU": "San Luis Obispo",
    "TCU": "Tuolumne-Calaveras",
    "TGU": "Tehama-Glenn",
    "TUU": "Tulare"
  };
  
  // Process each fire record
  for (const fire of fireData) {
    if (!fire.YEAR) continue;
    
    // Try to determine county
    let county = null;
    
    // Method 1: Extract from UNIT_ID if available
    if (fire.UNIT_ID) {
      // Try common patterns
      const caUnitMatch = String(fire.UNIT_ID).match(/CA-([A-Z]{3})/);
      if (caUnitMatch && unitToCounty[caUnitMatch[1]]) {
        county = unitToCounty[caUnitMatch[1]];
      } else {
        const simpleMatch = String(fire.UNIT_ID).match(/([A-Z]{3})/);
        if (simpleMatch && unitToCounty[simpleMatch[1]]) {
          county = unitToCounty[simpleMatch[1]];
        }
      }
    }
    
    // If we couldn't determine a county, use geographic region
    if (!county && fire.latitude && fire.longitude) {
      if (fire.latitude > 40) county = "Northern CA";
      else if (fire.latitude > 38) county = "Central CA";
      else if (fire.latitude > 35) county = "Central Coast";
      else county = "Southern CA";
    }
    
    // Default if we still have no county
    county = county || "Unknown";
    
    // Get or create the county data
    if (!countyYearMap.has(county)) {
      countyYearMap.set(county, new Map());
    }
    
    const yearMap = countyYearMap.get(county);
    
    // Get or create the data for this year
    const year = Math.floor(fire.YEAR); // Ensure it's an integer
    if (!yearMap.has(year)) {
      yearMap.set(year, { count: 0, acres: 0 });
    }
    
    // Update the count and acres
    const yearData = yearMap.get(year);
    yearData.count += 1;
    yearData.acres += (fire.GIS_ACRES || 0);
  }
  
  // Convert to array format
  const result = [];
  for (const [county, yearMap] of countyYearMap.entries()) {
    for (const [year, data] of yearMap.entries()) {
      result.push({
        county,
        year,
        count: data.count,
        acres: data.acres
      });
    }
  }
  
  return result;
}


function _availableYears(firesByCountyAndYear)
{
  const years = [...new Set(firesByCountyAndYear.map((d) => d.year))].sort();
  return years;
}


function _minYear(availableYears)
{
  return Math.min(...availableYears);
}


function _maxYear(availableYears)
{
  return Math.max(...availableYears);
}


function _getCumulativeDataThroughYear(firesByCountyAndYear,d3){return(
function (targetYear) {
  // Get data up through this year
  const relevantData = firesByCountyAndYear.filter((d) => d.year <= targetYear);

  // Group by county and sum
  const countySums = d3.rollup(
    relevantData,
    (group) => ({
      county: group[0].county,
      count: d3.sum(group, (d) => d.count),
      acres: d3.sum(group, (d) => d.acres),
      throughYear: targetYear
    }),
    (d) => d.county
  );

  // Convert to array and sort by count
  return Array.from(countySums.values()).sort((a, b) => b.count - a.count);
}
)}

function _cumulativeData(getCumulativeDataThroughYear,yearSlider)
{
  return getCumulativeDataThroughYear(yearSlider);
}


function _firesByCounty(fireData)
{
  // Create a map to hold county totals
  const countyMap = new Map();

  // Create mapping of UNIT_IDs to counties based on California fire jurisdictions
  const unitToCounty = {
    // CalFire Units
    BDU: "San Bernardino",
    BEU: "San Benito-Monterey",
    BTU: "Butte",
    CZU: "San Mateo-Santa Cruz",
    FKU: "Fresno-Kings",
    HUU: "Humboldt-Del Norte",
    LNU: "Sonoma-Lake-Napa",
    MEU: "Mendocino",
    MMU: "Madera-Mariposa-Merced",
    MRN: "Marin",
    MVU: "San Diego",
    NEU: "Nevada-Yuba-Placer",
    RRU: "Riverside",
    SCU: "Santa Clara",
    SHU: "Shasta-Trinity",
    SKU: "Siskiyou",
    SLU: "San Luis Obispo",
    TCU: "Tuolumne-Calaveras",
    TGU: "Tehama-Glenn",
    TUU: "Tulare"
    // Add more if needed
  };

  // Process each fire record
  for (const fire of fireData) {
    if (!fire.YEAR) continue;

    // Try to determine county
    let county = null;

    // Method 1: Extract from UNIT_ID if available
    if (fire.UNIT_ID) {
      // Try common CA-XXX-##### pattern
      const caUnitMatch = String(fire.UNIT_ID).match(/CA-([A-Z]{3})/);
      if (caUnitMatch && unitToCounty[caUnitMatch[1]]) {
        county = unitToCounty[caUnitMatch[1]];
      }
      // If that fails, try just looking for a 3-letter code
      else {
        const simpleMatch = String(fire.UNIT_ID).match(/([A-Z]{3})/);
        if (simpleMatch && unitToCounty[simpleMatch[1]]) {
          county = unitToCounty[simpleMatch[1]];
        }
      }
    }

    // If we couldn't determine a county, assign to region based on coordinates
    if (!county && fire.latitude && fire.longitude) {
      // Simple geographic regions
      if (fire.latitude > 40) county = "Northern CA";
      else if (fire.latitude > 38) county = "Central CA";
      else if (fire.latitude > 35) county = "Central Coast";
      else county = "Southern CA";
    }

    // Default if we still have no county
    county = county || "Unknown";

    // Update the county data
    if (!countyMap.has(county)) {
      countyMap.set(county, {
        county: county,
        count: 0,
        acres: 0,
        minYear: Infinity,
        maxYear: -Infinity
      });
    }

    const countyData = countyMap.get(county);
    countyData.count += 1;
    countyData.acres += fire.GIS_ACRES || 0;
    countyData.minYear = Math.min(countyData.minYear, fire.YEAR);
    countyData.maxYear = Math.max(countyData.maxYear, fire.YEAR);
  }

  // Convert to array and sort by count
  return Array.from(countyMap.values()).sort((a, b) => b.count - a.count);
}


function _topCounties(cumulativeData)
{
  return cumulativeData.slice(0, 12); // Show top 12 counties
}


function _yearSlider(availableYears,html,Event)
{
  const minYear = Math.min(...availableYears);
  const maxYear = Math.max(...availableYears);

  const form = html`<form style="font: 14px var(--sans-serif); display: flex; align-items: center; gap: 8px;">
    <label><b>Year: ${minYear} - ${maxYear}</b>
      <input type="range" name="year" min="${minYear}" max="${maxYear}" value="${minYear}" step="1" style="width: 400px;">
    </label>
    <span style="min-width: 40px; text-align: center;" id="year-display">${minYear}</span>
    <button id="play-button" style="margin-left: 8px;">▶ Play</button>
  </form>`;

  // Update displayed year when slider changes
  form.year.oninput = () => {
    form.value = +form.year.value;
    document.getElementById("year-display").textContent = form.value;
    form.dispatchEvent(new Event("input"));
  };

  // Play/pause animation
  let animationId;
  const playButton = form.querySelector("#play-button");

  playButton.onclick = (event) => {
    event.preventDefault();

    if (animationId) {
      // Stop animation
      clearInterval(animationId);
      animationId = null;
      playButton.textContent = "▶ Play";
    } else {
      // Start animation
      playButton.textContent = "⏸ Pause";

      animationId = setInterval(() => {
        const currentYear = +form.year.value;
        const nextYear = currentYear < maxYear ? currentYear + 1 : minYear;

        form.year.value = nextYear;
        form.year.oninput();
      }, 1000); // Change every second
    }
  };

  form.value = minYear;
  return form;
}


function _countySummaryStats(d3,cumulativeData,getCumulativeDataThroughYear,maxYear,html,selectedYear)
{
  const totalFires = d3.sum(cumulativeData, (d) => d.count);
  const totalAcres = d3.sum(cumulativeData, (d) => d.acres);
  const totalCounties = cumulativeData.length;

  // Calculate percentage of total historical fires
  const allTimeTotal = d3.sum(
    getCumulativeDataThroughYear(maxYear),
    (d) => d.count
  );
  const percentageOfTotal = (totalFires / allTimeTotal) * 100;

  return html`
    <div style="margin-top: 20px; padding: 15px; background: #f5f5f5; border-radius: 4px; font-family: sans-serif;">
      <h3 style="margin-top: 0; font-size: 18px;">California Fire Statistics (1984-${selectedYear})</h3>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px;">
        <div>
          <h4 style="margin: 0 0 8px; font-size: 14px;">Total Fires</h4>
          <p style="margin: 0; font-size: 24px; font-weight: bold;">${totalFires.toLocaleString()}</p>
          <p style="margin: 4px 0 0; font-size: 12px; color: #666;">${percentageOfTotal.toFixed(
            1
          )}% of all fires through ${maxYear}</p>
        </div>
        <div>
          <h4 style="margin: 0 0 8px; font-size: 14px;">Total Acres Burned</h4>
          <p style="margin: 0; font-size: 24px; font-weight: bold;">${Math.round(
            totalAcres
          ).toLocaleString()}</p>
        </div>
        <div>
          <h4 style="margin: 0 0a 8px; font-size: 14px;">Counties/Regions with Fires</h4>
          <p style="margin: 0; font-size: 24px; font-weight: bold;">${totalCounties}</p>
        </div>
      </div>
      
      <div style="margin-top: 15px;">
        <h4 style="margin: 0 0 8px; font-size: 14px;">County with Most Fires</h4>
        <p style="margin: 0;">${
          cumulativeData[0].county
        }: ${cumulativeData[0].count.toLocaleString()} fires (${Math.round(
    cumulativeData[0].acres
  ).toLocaleString()} acres)</p>
      </div>
    </div>
  `;
}


function _countyBarChart(topCounties,d3,Plot)
{
  // Get your data
  const data = topCounties;

  // Create a color scale with different colors for each county
  const countyColors = d3
    .scaleOrdinal()
    .domain(data.map((d) => d.county))
    .range(d3.schemeTableau10); // Use a colorful categorical palette

  return Plot.plot({
    title: `Cumulative Fire Count by County (1984-2023)`,
    height: 500,
    marginLeft: 150, // More space for county names
    marginRight: 100, // More space for labels that might be cut off
    x: {
      label: "Total Number of Fires →",
      grid: true
    },
    y: {
      label: null,
      domain: data.map((d) => d.county),
      padding: 0.2
    },
    marks: [
      Plot.barX(data, {
        x: "count",
        y: "county",
        fill: (d) => countyColors(d.county), // Use different colors per county
        sort: { y: "-x" }
      }),
      Plot.text(data, {
        x: (d) => d.count + 10, // Position text with more padding
        y: "county",
        text: (d) => d.count.toLocaleString(), // Format with commas
        textAnchor: "start",
        dx: 5,
        fontSize: 12
      })
    ],
    style: {
      fontSize: 14,
      fontFamily: "sans-serif"
    }
  });
}


function _palisadesFireData(FileAttachment){return(
FileAttachment(
  "DINS_2025_Palisades_Public_View (3).csv"
).csv()
)}

function _dwpHydrantData(FileAttachment){return(
FileAttachment("Fire_Hydrants_(DWP) (2).csv").csv()
)}

function _palisadesHydrants(palisadesAreaHydrants)
{
  // Process the existing data array
  return palisadesAreaHydrants.map((h) => {
    // Convert Web Mercator to lat/long
    const webMercatorToLatLong = (x, y) => {
      const earthRadius = 6378137; // Earth's radius in meters
      const lonRad = x / earthRadius;
      const lon = (lonRad * 180) / Math.PI;

      const latRad = Math.PI / 2 - 2 * Math.atan(Math.exp(-y / earthRadius));
      const lat = (latRad * 180) / Math.PI;

      return [lon, lat];
    };

    // Parse X and Y as numbers if they're strings
    const x = typeof h.X === "string" ? parseFloat(h.X) : h.X;
    const y = typeof h.Y === "string" ? parseFloat(h.Y) : h.Y;

    // Create a new object with all the original properties plus coordinates
    const hydrant = { ...h };

    // Add latitude and longitude properties
    [hydrant.longitude, hydrant.latitude] = webMercatorToLatLong(x, y);

    return hydrant;
  });
}


function _processedHydrantData(dwpHydrantData)
{
  // Create a copy of the data to avoid modifying the original
  const data = dwpHydrantData.map((d) => ({ ...d }));

  // Process coordinates and other fields
  data.forEach((d) => {
    // Make sure X and Y are properly parsed as numbers
    d.X = typeof d.X === "string" ? parseFloat(d.X) : d.X;
    d.Y = typeof d.Y === "string" ? parseFloat(d.Y) : d.Y;

    // Convert from Web Mercator to WGS84 (lat/long)
    const webMercatorToLatLong = (x, y) => {
      const earthRadius = 6378137; // Earth's radius in meters
      const lonRad = x / earthRadius;
      const lon = (lonRad * 180) / Math.PI;

      const latRad = Math.PI / 2 - 2 * Math.atan(Math.exp(-y / earthRadius));
      const lat = (latRad * 180) / Math.PI;

      return [lon, lat];
    };

    // Store both original coordinates and converted lat/long
    [d.longitude, d.latitude] = webMercatorToLatLong(d.X, d.Y);

    // Create a formatted tooltip
    d.tooltipContent = `Hydrant ID: ${d.HYDRTS_ID}\nMake: ${d.MAKE_DESCRIPTION}\nSize: ${d.SIZE_CODE}\nMain Size: ${d.MAIN_SIZE}`;
  });

  return data;
}


function _processedPalisadesData(palisadesFireData)
{
  // Create a copy of the data to avoid modifying the original
  const data = palisadesFireData.map((d) => ({ ...d }));

  // Create categorical damage levels for better visualization
  data.forEach((d) => {
    // Make sure X and Y are properly parsed as numbers
    d.X = typeof d.X === "string" ? parseFloat(d.X) : d.X;
    d.Y = typeof d.Y === "string" ? parseFloat(d.Y) : d.Y;

    // Convert from Web Mercator to WGS84 (lat/long) if needed
    // Using the formula for Web Mercator to lat/long conversion
    const webMercatorToLatLong = (x, y) => {
      const earthRadius = 6378137; // Earth's radius in meters
      const lonRad = x / earthRadius;
      const lon = (lonRad * 180) / Math.PI;

      const latRad = Math.PI / 2 - 2 * Math.atan(Math.exp(-y / earthRadius));
      const lat = (latRad * 180) / Math.PI;

      return [lon, lat];
    };

    // Store both original coordinates and converted lat/long
    [d.longitude, d.latitude] = webMercatorToLatLong(d.X, d.Y);

    // Add damage categorization with clear color progression
    if (!d.DAMAGE) {
      d.DAMAGE = "Unknown";
      d.damageLevel = 0;
      d.damageCat = "No Damage/Unknown";
    } else if (d.DAMAGE.includes(">50%") || d.DAMAGE.includes("Destroyed")) {
      d.damageLevel = 4; // Severe - darkest
      d.damageCat = "Destroyed (>50%)";
    } else if (d.DAMAGE.includes("Major")) {
      d.damageLevel = 3; // Major - darker
      d.damageCat = "Major Damage (25-50%)";
    } else if (d.DAMAGE.includes("Minor")) {
      d.damageLevel = 2; // Minor - lighter
      d.damageCat = "Minor Damage (10-25%)";
    } else if (d.DAMAGE.includes("Affected")) {
      d.damageLevel = 1; // Affected - lightest
      d.damageCat = "Affected (<10%)";
    } else {
      d.damageLevel = 0; // No damage
      d.damageCat = "No Damage/Unknown";
    }
  });

  return data;
}


function _palisadesBounds(d3,processedPalisadesData)
{
  const padding = 0.01; // Add some padding for better visualization
  
  const bounds = {
    minLon: d3.min(processedPalisadesData, d => d.longitude) - padding,
    maxLon: d3.max(processedPalisadesData, d => d.longitude) + padding,
    minLat: d3.min(processedPalisadesData, d => d.latitude) - padding,
    maxLat: d3.max(processedPalisadesData, d => d.latitude) + padding
  };
  
  return bounds;
}


function _palisadesAreaHydrants(processedHydrantData,palisadesBounds)
{
  // Filter hydrants to those in the Palisades affected area
  // Add a margin to include nearby hydrants
  const margin = 0.02; // A bit wider margin to include nearby hydrants
  
  return processedHydrantData.filter(h => 
    h.longitude >= palisadesBounds.minLon - margin &&
    h.longitude <= palisadesBounds.maxLon + margin &&
    h.latitude >= palisadesBounds.minLat - margin &&
    h.latitude <= palisadesBounds.maxLat + margin
  );
}


function _nearbyHydrants(palisadesAreaHydrants)
{
  // Since we already have palisadesAreaHydrants loaded with 2948 records,
  // let's process these directly instead of re-filtering
  return palisadesAreaHydrants.map((h) => {
    // Create a copy with additional properties
    const hydrant = { ...h };

    // Convert Web Mercator to lat/long
    const webMercatorToLatLong = (x, y) => {
      const earthRadius = 6378137; // Earth's radius in meters
      const lonRad = x / earthRadius;
      const lon = (lonRad * 180) / Math.PI;

      const latRad = Math.PI / 2 - 2 * Math.atan(Math.exp(-y / earthRadius));
      const lat = (latRad * 180) / Math.PI;

      return [lon, lat];
    };

    // Parse X and Y as numbers if they're strings
    const x = typeof h.X === "string" ? parseFloat(h.X) : h.X;
    const y = typeof h.Y === "string" ? parseFloat(h.Y) : h.Y;

    // Convert coordinates
    [hydrant.longitude, hydrant.latitude] = webMercatorToLatLong(x, y);

    return hydrant;
  });
}


function _damageWithHydrantDistance(processedPalisadesData,nearbyHydrants)
{
  // Haversine formula for more accurate distance calculation
  const haversine = (lat1, lon1, lat2, lon2) => {
    // Convert latitude and longitude from degrees to radians
    const toRad = value => value * Math.PI / 180;
    const R = 6371e3; // Earth's radius in meters
    const φ1 = toRad(lat1);
    const φ2 = toRad(lat2);
    const Δφ = toRad(lat2 - lat1);
    const Δλ = toRad(lon2 - lon1);

    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c; // Distance in meters
  };
  
  const structures = processedPalisadesData.map(structure => {
    // Skip structures without valid coordinates
    if (!structure.latitude || !structure.longitude) {
      return {...structure, nearestHydrantDistance: null, distanceBucket: "Unknown"};
    }
    
    // Find distance to nearest hydrant
    let minDistance = Infinity;
    let nearestHydrant = null;
    
    for (const hydrant of nearbyHydrants) {
      if (!hydrant.latitude || !hydrant.longitude) continue;
      
      const distance = haversine(
        structure.latitude, structure.longitude,
        hydrant.latitude, hydrant.longitude
      );
      
      if (distance < minDistance) {
        minDistance = distance;
        nearestHydrant = hydrant;
      }
    }
    
    // Add distance to the structure data
    return {
      ...structure,
      nearestHydrantDistance: minDistance,
      nearestHydrantId: nearestHydrant?.HYDRTS_ID,
      nearestHydrantMake: nearestHydrant?.MAKE_DESCRIPTION,
      distanceBucket: bucketDistance(minDistance)
    };
  });
  
  return structures;
  
  // Helper function to group distances into buckets for visualization
  function bucketDistance(distance) {
    if (distance < 100) return "< 100m";
    if (distance < 200) return "100-200m";
    if (distance < 300) return "200-300m";
    if (distance < 500) return "300-500m";
    return "> 500m";
  }
}


function _damageSummaryByDistance(d3,damageWithHydrantDistance)
{
  const summary = d3.rollup(
    damageWithHydrantDistance,
    (group) => {
      return {
        count: group.length,
        destroyedCount: group.filter((d) => d.damageLevel === 4).length,
        majorDamageCount: group.filter((d) => d.damageLevel === 3).length,
        minorDamageCount: group.filter((d) => d.damageLevel === 2).length,
        affectedCount: group.filter((d) => d.damageLevel === 1).length,
        noDamageCount: group.filter((d) => d.damageLevel === 0).length,
        avgDamageLevel: d3.mean(group, (d) => d.damageLevel),
        damagePercentage:
          (group.filter((d) => d.damageLevel >= 3).length / group.length) * 100
      };
    },
    (d) => d.distanceBucket
  );

  // Convert to array and sort by distance
  const distanceOrder = [
    "< 100m",
    "100-200m",
    "200-300m",
    "300-500m",
    "> 500m"
  ];

  return Array.from(summary, ([bucket, data]) => ({
    distanceBucket: bucket,
    ...data
  })).sort(
    (a, b) =>
      distanceOrder.indexOf(a.distanceBucket) -
      distanceOrder.indexOf(b.distanceBucket)
  );
}


function _focusOnPalisadesArea()
{
  // Define specific LA County/Palisades area coordinates
  // These are approximate values for the Pacific Palisades area
  return {
    minLon: -118.58,
    maxLon: -118.52,
    minLat: 34.04,
    maxLat: 34.08
  };
}


function _damageAndHydrantsMap(d3,processedPalisadesData,Plot,california,palisadesHydrants)
{
  // Create a container for our plot and controls
  const container = d3.create("div");

  // Create slider control div
  const controlDiv = container
    .append("div")
    .style("padding", "10px")
    .style("background", "#f5f5f5")
    .style("border-bottom", "1px solid #ddd");

  // Add label for slider
  controlDiv
    .append("label")
    .text("Hydrant Opacity: ")
    .style("margin-right", "10px")
    .style("font-family", "system-ui, sans-serif")
    .style("font-size", "14px");

  // Add slider
  const slider = controlDiv
    .append("input")
    .attr("type", "range")
    .attr("min", "0.1")
    .attr("max", "1.0")
    .attr("step", "0.1")
    .attr("value", "0.7") // Default opacity
    .style("vertical-align", "middle");

  // Create div for the plot
  const plotDiv = container.append("div");

  // Variables
  const focus = {
    // Use the actual extent of the fire damage as our focus area
    minLon: d3.min(processedPalisadesData, (d) => d.longitude) - 0.01,
    maxLon: d3.max(processedPalisadesData, (d) => d.longitude) + 0.01,
    minLat: d3.min(processedPalisadesData, (d) => d.latitude) - 0.01,
    maxLat: d3.max(processedPalisadesData, (d) => d.latitude) + 0.01
  };

  // Function to render plot with given hydrant opacity
  const renderPlot = (hydrantOpacity) => {
    // Create separate layers to ensure proper drawing order
    const baseLayer = Plot.geo(
      california.features.filter((f) => f.properties.name === "Los Angeles"),
      {
        fill: "#f8f8f8",
        stroke: "#999",
        strokeWidth: 1
      }
    );

    // Make damage points more visible
    const damageLayer = Plot.dot(processedPalisadesData, {
      x: "longitude",
      y: "latitude",
      fill: "damageCat",
      r: (d) => Math.sqrt(d.damageLevel * 12) + 2,
      fillOpacity: 0.6, // Increased opacity for damage
      stroke: (d) => (d.damageLevel >= 3 ? "#990000" : null),
      strokeWidth: (d) => (d.damageLevel >= 3 ? 0.8 : 0),
      title: (d) => `Damage: ${d.DAMAGE}\nType: ${d.STRUCTURETYPE}`
    });

    // Use triangles for hydrants with adjustable opacity
    const hydrantLayer = Plot.dot(palisadesHydrants, {
      x: "longitude",
      y: "latitude",
      symbol: "triangle",
      r: 4,
      fill: "#0066cc",
      fillOpacity: hydrantOpacity, // Use the opacity from slider
      stroke: "white",
      strokeWidth: 0.8,
      title: (d) =>
        `Hydrant ID: ${d.HYDRTS_ID}\nMake: ${d.MAKE_DESCRIPTION}\nSize: ${d.SIZE_CODE}`
    });

    // Legend
    const legendItems = [
      {
        x: focus.minLon + 0.005,
        y: focus.maxLat - 0.005,
        text: "● Damage Points",
        fontSize: 12,
        textAnchor: "start",
        fill: "#d73027"
      },
      {
        x: focus.minLon + 0.005,
        y: focus.maxLat - 0.01,
        text: "▲ Hydrants",
        fontSize: 12,
        textAnchor: "start",
        fill: "#0066cc"
      }
    ];

    const legendAnnotation = Plot.text(legendItems, {
      x: "x",
      y: "y",
      text: "text",
      fontSize: "fontSize",
      textAnchor: "textAnchor",
      fill: "fill"
    });

    // Create and return the plot
    return Plot.plot({
      title: "Palisades Fire: Damage and DWP Hydrant Locations",
      width: 900,
      height: 650,
      margin: 40,
      projection: {
        type: "mercator",
        domain: {
          type: "MultiPoint",
          coordinates: [
            [focus.minLon, focus.minLat],
            [focus.maxLon, focus.maxLat]
          ]
        }
      },
      color: {
        type: "categorical",
        domain: [
          "Destroyed (>50%)",
          "Major Damage (25-50%)",
          "Minor Damage (10-25%)",
          "Affected (<10%)",
          "No Damage/Unknown"
        ],
        range: ["#d73027", "#fc8d59", "#fee090", "#e0f3f8", "#f5f5f5"]
      },
      marks: [baseLayer, damageLayer, hydrantLayer, legendAnnotation],
      style: {
        backgroundColor: "white",
        fontSize: 14,
        fontFamily: "system-ui, sans-serif"
      }
    });
  };

  // Initial render
  plotDiv.append(() => renderPlot(0.7));

  // Update on slider change
  slider.on("input", function () {
    // Clear the previous plot
    plotDiv.html("");
    // Render with new opacity
    plotDiv.append(() => renderPlot(parseFloat(this.value)));
  });

  // Return the container with controls and plot
  return container.node();
}


function _selectedSeason(html)
{
  const seasons = ["All Seasons", "Spring", "Summer", "Fall", "Winter"];
  const form = html`<form style="font: 14px var(--sans-serif)">
    <label><b>Season: </b>
      <select name="season">
        ${seasons.map((season) =>
          Object.assign(html`<option>`, { textContent: season })
        )}
      </select>
    </label>
  </form>`;
  form.value = "All Seasons";
  form.oninput = () => (form.value = form.season.value);
  return form;
}


function _viewType(html)
{
  const options = ["Fires", "Acres Burned", "Average Size"];
  const form = html`<form style="font: 14px var(--sans-serif)">
    <label><b>View: </b>
      <select name="type">
        ${options.map(option => Object.assign(html`<option>`, {textContent: option}))}
      </select>
    </label>
  </form>`;
  form.value = "Fires";
  form.oninput = () => form.value = form.type.value;
  return form;
}


function _43(html,seasonalData,seasonColors,selectedSeason,seasonalBarChart,monthlyBarChart){return(
html`
<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 16px; margin-bottom: 20px;">
  ${["Spring", "Summer", "Fall", "Winter"].map((season) => {
    const seasonData = seasonalData.find((d) => d.season === season) || {
      count: 0,
      acres: 0,
      avgSize: 0
    };

    return html`
      <div style="
        padding: 12px;
        border-radius: 4px;
        box-shadow: 0 1px 3px rgba(0,0,0,0.12);
        border-left: 4px solid ${seasonColors[season]};
        background: ${selectedSeason === season ? "#f5f5f5" : "white"};
      ">
        <h3 style="margin: 0 0 8px; font-weight: bold;">${season}</h3>
        <div>
          <p style="margin: 4px 0;">Fires: <strong>${seasonData.count.toLocaleString()}</strong></p>
          <p style="margin: 4px 0;">Acres: <strong>${Math.round(
            seasonData.acres
          ).toLocaleString()}</strong></p>
          <p style="margin: 4px 0;">Avg Size: <strong>${Math.round(
            seasonData.avgSize
          ).toLocaleString()} acres</strong></p>
        </div>
      </div>
    `;
  })}
</div>

<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px;">
  <div style="border: 1px solid #ddd; border-radius: 4px; padding: 16px; background: white;">
    ${seasonalBarChart}
  </div>
  
  <div style="border: 1px solid #ddd; border-radius: 4px; padding: 16px; background: white;">
    ${monthlyBarChart}
  </div>
</div>
`
)}

function _seasonalTrendsChart(viewType,seasonalTrends,Plot,d3,seasonColors)
{
  const getValue = (d) => {
    if (viewType === "Acres Burned") return d.acres;
    if (viewType === "Average Size") return d.avgSize;
    return d.count;
  };

  const yLabel =
    viewType === "Acres Burned"
      ? "Acres Burned"
      : viewType === "Average Size"
      ? "Average Fire Size (acres)"
      : "Number of Fires";

  // Get year range
  const years = Array.from(new Set(seasonalTrends.map((d) => d.year))).sort();
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);

  return Plot.plot({
    title: "Seasonal Trends Over Time",
    height: 500,
    marginLeft: 60,
    marginBottom: 40,
    x: {
      label: "Year",
      domain: [minYear, maxYear],
      tickFormat: (d) => d.toString()
    },
    y: {
      label: yLabel,
      grid: true
    },
    marks: [
      // Add grid lines
      Plot.ruleX(d3.range(minYear, maxYear + 1, 5), {
        stroke: "#ddd",
        strokeDasharray: "3,3"
      }),
      Plot.ruleY({
        stroke: "#ddd",
        strokeDasharray: "3,3"
      }),

      // Add lines for each season
      Plot.line(
        seasonalTrends.filter((d) => d.season === "Spring"),
        {
          x: "year",
          y: getValue,
          stroke: seasonColors.get("Spring"),
          strokeWidth: 2
        }
      ),
      Plot.line(
        seasonalTrends.filter((d) => d.season === "Summer"),
        {
          x: "year",
          y: getValue,
          stroke: seasonColors.get("Summer"),
          strokeWidth: 2
        }
      ),
      Plot.line(
        seasonalTrends.filter((d) => d.season === "Fall"),
        {
          x: "year",
          y: getValue,
          stroke: seasonColors.get("Fall"),
          strokeWidth: 2
        }
      ),
      Plot.line(
        seasonalTrends.filter((d) => d.season === "Winter"),
        {
          x: "year",
          y: getValue,
          stroke: seasonColors.get("Winter"),
          strokeWidth: 2
        }
      ),

      // Add dots for each season
      Plot.dot(
        seasonalTrends.filter((d) => d.season === "Spring"),
        {
          x: "year",
          y: getValue,
          fill: seasonColors.get("Spring"),
          stroke: "white",
          strokeWidth: 1,
          r: 4,
          tip: true
        }
      ),
      Plot.dot(
        seasonalTrends.filter((d) => d.season === "Summer"),
        {
          x: "year",
          y: getValue,
          fill: seasonColors.get("Summer"),
          stroke: "white",
          strokeWidth: 1,
          r: 4,
          tip: true
        }
      ),
      Plot.dot(
        seasonalTrends.filter((d) => d.season === "Fall"),
        {
          x: "year",
          y: getValue,
          fill: seasonColors.get("Fall"),
          stroke: "white",
          strokeWidth: 1,
          r: 4,
          tip: true
        }
      ),
      Plot.dot(
        seasonalTrends.filter((d) => d.season === "Winter"),
        {
          x: "year",
          y: getValue,
          fill: seasonColors.get("Winter"),
          stroke: "white",
          strokeWidth: 1,
          r: 4,
          tip: true
        }
      )
    ]
  });
}


function _seasonalTrendsWithLegend(html,seasonColors,seasonalTrendsChart){return(
html`
<div style="border: 1px solid #ddd; border-radius: 4px; padding: 16px; background: white;">
  <h3 style="margin-top: 0; margin-bottom: 12px; font-size: 18px;">Seasonal Trends Over Time</h3>
  
  <div style="display: flex; margin-bottom: 16px;">
    <div style="display: flex; align-items: center; margin-right: 16px;">
      <div style="width: 16px; height: 16px; background: ${seasonColors.get(
        "Spring"
      )}; margin-right: 6px;"></div>
      <span>Spring</span>
    </div>
    <div style="display: flex; align-items: center; margin-right: 16px;">
      <div style="width: 16px; height: 16px; background: ${seasonColors.get(
        "Summer"
      )}; margin-right: 6px;"></div>
      <span>Summer</span>
    </div>
    <div style="display: flex; align-items: center; margin-right: 16px;">
      <div style="width: 16px; height: 16px; background: ${seasonColors.get(
        "Fall"
      )}; margin-right: 6px;"></div>
      <span>Fall</span>
    </div>
    <div style="display: flex; align-items: center;">
      <div style="width: 16px; height: 16px; background: ${seasonColors.get(
        "Winter"
      )}; margin-right: 6px;"></div>
      <span>Winter</span>
    </div>
  </div>
  
  ${seasonalTrendsChart}
</div>
`
)}

function _seasonalBarChart(viewType,Plot,seasonColors,seasonalData)
{
  const getValue = (d) => {
    if (viewType === "Acres Burned") return d.acres;
    if (viewType === "Average Size") return d.avgSize;
    return d.count;
  };

  const yLabel =
    viewType === "Acres Burned"
      ? "Acres Burned"
      : viewType === "Average Size"
      ? "Average Fire Size (acres)"
      : "Number of Fires";

  return Plot.plot({
    title: "Seasonal Fire Distribution",
    height: 400,
    marginLeft: 60,
    x: {
      label: "Season",
      domain: ["Spring", "Summer", "Fall", "Winter"]
    },
    y: {
      label: yLabel,
      grid: true
    },
    color: {
      domain: ["Spring", "Summer", "Fall", "Winter"],
      range: [
        seasonColors.get("Spring"),
        seasonColors.get("Summer"),
        seasonColors.get("Fall"),
        seasonColors.get("Winter")
      ]
    },
    marks: [
      Plot.barY(seasonalData, {
        x: "season",
        y: getValue,
        fill: "season",
        tip: true
      }),
      Plot.ruleY([0])
    ]
  });
}


function _seasonColors(){return(
new Map([
  ["Spring", "#4CAF50"],
  ["Summer", "#FF5722"],
  ["Fall", "#FF9800"],
  ["Winter", "#2196F3"]
])
)}

function _filteredFireData1(fireData,selectedYear,selectedSeason)
{
  // Filter out records with missing critical data
  return fireData.filter(
    (d) =>
      d.SEASON &&
      d.YEAR &&
      d.GIS_ACRES &&
      (selectedYear === "All Years" || +d.YEAR === +selectedYear) &&
      (selectedSeason === "All Seasons" || d.SEASON === selectedSeason)
  );
}


function _seasonalData(d3,filteredFireData1)
{
  return d3
    .rollups(
      filteredFireData1,
      (group) => {
        const totalFires = group.length;
        const totalAcres = d3.sum(group, (d) => d.GIS_ACRES);
        return {
          season: group[0].SEASON,
          count: totalFires,
          acres: totalAcres,
          avgSize: totalAcres / totalFires
        };
      },
      (d) => d.SEASON
    )
    .map(([_, data]) => data);
}


function _monthlyData(d3,filteredFireData1)
{
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  
  return d3.rollups(
    filteredFireData1,
    group => {
      const monthNum = group[0].MONTH;
      const season = ['Winter', 'Winter', 'Spring', 'Spring', 'Spring', 
                     'Summer', 'Summer', 'Summer', 'Fall', 'Fall', 'Fall', 'Winter'][monthNum-1];
      return {
        month: monthNames[monthNum - 1],
        monthNum,
        season,
        count: group.length,
        acres: d3.sum(group, d => d.GIS_ACRES),
        avgSize: d3.sum(group, d => d.GIS_ACRES) / group.length
      };
    },
    d => d.MONTH
  )
  .map(([_, data]) => data)
  .sort((a, b) => a.monthNum - b.monthNum);
}


function _monthlyBarChart(viewType,Plot,monthlyData,seasonColors)
{
  const getValue = (d) => {
    if (viewType === "Acres Burned") return d.acres;
    if (viewType === "Average Size") return d.avgSize;
    return d.count;
  };

  const yLabel =
    viewType === "Acres Burned"
      ? "Acres Burned"
      : viewType === "Average Size"
      ? "Average Fire Size (acres)"
      : "Number of Fires";

  return Plot.plot({
    title: "Monthly Fire Patterns",
    height: 400,
    marginLeft: 60,
    marginBottom: 60,
    x: {
      label: "Month",
      domain: monthlyData.map((d) => d.month),
      tickRotate: -45
    },
    y: {
      label: yLabel,
      grid: true
    },
    color: {
      domain: ["Spring", "Summer", "Fall", "Winter"],
      range: [
        seasonColors.get("Spring"),
        seasonColors.get("Summer"),
        seasonColors.get("Fall"),
        seasonColors.get("Winter")
      ]
    },
    marks: [
      Plot.barY(monthlyData, {
        x: "month",
        y: getValue,
        fill: "season",
        tip: true
      }),
      Plot.ruleY([0])
    ]
  });
}


function _seasonalTrends(d3,filteredFireData1)
{
  // Group data by season and year
  const trendsData = [];

  // Get all seasons and years
  const seasons = ["Spring", "Summer", "Fall", "Winter"];
  const years = d3.range(
    d3.min(filteredFireData1, (d) => d.YEAR),
    d3.max(filteredFireData1, (d) => d.YEAR) + 1
  );

  // For each season and year combination
  for (const season of seasons) {
    const seasonData = [];

    for (const year of years) {
      const records = filteredFireData1.filter(
        (d) => d.SEASON === season && d.YEAR === year
      );

      if (records.length > 0) {
        seasonData.push({
          season: season,
          year: year,
          count: records.length,
          acres: d3.sum(records, (d) => d.GIS_ACRES),
          avgSize: d3.sum(records, (d) => d.GIS_ACRES) / records.length
        });
      }
    }

    trendsData.push(...seasonData);
  }

  return trendsData;
}


export default function define(runtime, observer) {
  const main = runtime.module();
  function toString() { return this.url; }
  const fileAttachments = new Map([
    ["fire_data_cleaned-1.csv", {url: new URL("./files/6ee6bae54af4dead7ab8c3c17afa30d6ba85d62526545921de650fda1f226bfb756fa0e0de395967a9743bd4ec286a862010801f9b5bbe501cd34b8d2c717ee4.csv", import.meta.url), mimeType: "text/csv", toString}],
    ["california_fire_hydrants_with_latlong.csv", {url: new URL("./files/20c44db9b4fef8b5157f91bb0fce23873d561fcbd75d4af89837d13e10bde22580ee170039dcc01d6518943e46bece2dc0e552b1a424b0d36d625b47f7ae7679.csv", import.meta.url), mimeType: "text/csv", toString}],
    ["DINS_2025_Palisades_Public_View (3).csv", {url: new URL("./files/b00863b95cec5a880bd4e739f1faf8b0ea411b71cc8121c811dcfbfb4607df566c5d0e83daec08c3ca7dcb5d8a04c008697b11cf2184005116e457db096483c4.csv", import.meta.url), mimeType: "text/csv", toString}],
    ["Fire_Hydrants_(DWP) (2).csv", {url: new URL("./files/237c9bc97c56e269062e2faba6407716d9cafc345bbcaa8a5409cf786bf6074851de555aa8bbc208112ac28b3e598c3533220d473fa9de181a141ccd8720529a.csv", import.meta.url), mimeType: "text/csv", toString}]
  ]);
  main.builtin("FileAttachment", runtime.fileAttachments(name => fileAttachments.get(name)));
  main.variable(observer()).define(["md"], _1);
  main.variable(observer("Plot")).define("Plot", ["require"], _Plot);
  main.variable(observer("d3")).define("d3", ["require"], _d3);
  main.variable(observer("topojson")).define("topojson", ["require"], _topojson);
  main.variable(observer("california")).define("california", ["d3"], _california);
  main.variable(observer("fireData")).define("fireData", ["FileAttachment"], _fireData);
  main.variable(observer("hydrantData")).define("hydrantData", ["FileAttachment"], _hydrantData);
  main.variable(observer("webMercatorToLatLon")).define("webMercatorToLatLon", _webMercatorToLatLon);
  main.variable(observer("filteredFireData")).define("filteredFireData", ["selectedYear","fireData"], _filteredFireData);
  main.variable(observer("filteredHydrantData")).define("filteredHydrantData", ["hydrantData","selectedCounty"], _filteredHydrantData);
  main.variable(observer("parsedHydrantData")).define("parsedHydrantData", ["filteredHydrantData"], _parsedHydrantData);
  main.variable(observer("viewof selectedCounty")).define("viewof selectedCounty", ["california","html"], _selectedCounty);
  main.variable(observer("selectedCounty")).define("selectedCounty", ["Generators", "viewof selectedCounty"], (G, _) => G.input(_));
  main.variable(observer("viewof selectedYear")).define("viewof selectedYear", ["fireData","html"], _selectedYear);
  main.variable(observer("selectedYear")).define("selectedYear", ["Generators", "viewof selectedYear"], (G, _) => G.input(_));
  main.variable(observer("viewof vizType")).define("viewof vizType", ["html"], _vizType);
  main.variable(observer("vizType")).define("vizType", ["Generators", "viewof vizType"], (G, _) => G.input(_));
  main.variable(observer("fireStats")).define("fireStats", ["filteredFireData","d3","html","selectedYear"], _fireStats);
  main.variable(observer("legend")).define("legend", ["html","vizType"], _legend);
  main.variable(observer("mainPlot")).define("mainPlot", ["california","selectedCounty","Plot","vizType","filteredFireData","parsedHydrantData"], _mainPlot);
  main.variable(observer("firesByCountyAndYear")).define("firesByCountyAndYear", ["fireData"], _firesByCountyAndYear);
  main.variable(observer("availableYears")).define("availableYears", ["firesByCountyAndYear"], _availableYears);
  main.variable(observer("minYear")).define("minYear", ["availableYears"], _minYear);
  main.variable(observer("maxYear")).define("maxYear", ["availableYears"], _maxYear);
  main.variable(observer("getCumulativeDataThroughYear")).define("getCumulativeDataThroughYear", ["firesByCountyAndYear","d3"], _getCumulativeDataThroughYear);
  main.variable(observer("cumulativeData")).define("cumulativeData", ["getCumulativeDataThroughYear","yearSlider"], _cumulativeData);
  main.variable(observer("firesByCounty")).define("firesByCounty", ["fireData"], _firesByCounty);
  main.variable(observer("topCounties")).define("topCounties", ["cumulativeData"], _topCounties);
  main.variable(observer("viewof yearSlider")).define("viewof yearSlider", ["availableYears","html","Event"], _yearSlider);
  main.variable(observer("yearSlider")).define("yearSlider", ["Generators", "viewof yearSlider"], (G, _) => G.input(_));
  main.variable(observer("countySummaryStats")).define("countySummaryStats", ["d3","cumulativeData","getCumulativeDataThroughYear","maxYear","html","selectedYear"], _countySummaryStats);
  main.variable(observer("countyBarChart")).define("countyBarChart", ["topCounties","d3","Plot"], _countyBarChart);
  main.variable(observer("palisadesFireData")).define("palisadesFireData", ["FileAttachment"], _palisadesFireData);
  main.variable(observer("dwpHydrantData")).define("dwpHydrantData", ["FileAttachment"], _dwpHydrantData);
  main.variable(observer("palisadesHydrants")).define("palisadesHydrants", ["palisadesAreaHydrants"], _palisadesHydrants);
  main.variable(observer("processedHydrantData")).define("processedHydrantData", ["dwpHydrantData"], _processedHydrantData);
  main.variable(observer("processedPalisadesData")).define("processedPalisadesData", ["palisadesFireData"], _processedPalisadesData);
  main.variable(observer("palisadesBounds")).define("palisadesBounds", ["d3","processedPalisadesData"], _palisadesBounds);
  main.variable(observer("palisadesAreaHydrants")).define("palisadesAreaHydrants", ["processedHydrantData","palisadesBounds"], _palisadesAreaHydrants);
  main.variable(observer("nearbyHydrants")).define("nearbyHydrants", ["palisadesAreaHydrants"], _nearbyHydrants);
  main.variable(observer("damageWithHydrantDistance")).define("damageWithHydrantDistance", ["processedPalisadesData","nearbyHydrants"], _damageWithHydrantDistance);
  main.variable(observer("damageSummaryByDistance")).define("damageSummaryByDistance", ["d3","damageWithHydrantDistance"], _damageSummaryByDistance);
  main.variable(observer("focusOnPalisadesArea")).define("focusOnPalisadesArea", _focusOnPalisadesArea);
  main.variable(observer("damageAndHydrantsMap")).define("damageAndHydrantsMap", ["d3","processedPalisadesData","Plot","california","palisadesHydrants"], _damageAndHydrantsMap);
  main.variable(observer("viewof selectedSeason")).define("viewof selectedSeason", ["html"], _selectedSeason);
  main.variable(observer("selectedSeason")).define("selectedSeason", ["Generators", "viewof selectedSeason"], (G, _) => G.input(_));
  main.variable(observer("viewof viewType")).define("viewof viewType", ["html"], _viewType);
  main.variable(observer("viewType")).define("viewType", ["Generators", "viewof viewType"], (G, _) => G.input(_));
  main.variable(observer()).define(["html","seasonalData","seasonColors","selectedSeason","seasonalBarChart","monthlyBarChart"], _43);
  main.variable(observer("seasonalTrendsChart")).define("seasonalTrendsChart", ["viewType","seasonalTrends","Plot","d3","seasonColors"], _seasonalTrendsChart);
  main.variable(observer("seasonalTrendsWithLegend")).define("seasonalTrendsWithLegend", ["html","seasonColors","seasonalTrendsChart"], _seasonalTrendsWithLegend);
  main.variable(observer("seasonalBarChart")).define("seasonalBarChart", ["viewType","Plot","seasonColors","seasonalData"], _seasonalBarChart);
  main.variable(observer("seasonColors")).define("seasonColors", _seasonColors);
  main.variable(observer("filteredFireData1")).define("filteredFireData1", ["fireData","selectedYear","selectedSeason"], _filteredFireData1);
  main.variable(observer("seasonalData")).define("seasonalData", ["d3","filteredFireData1"], _seasonalData);
  main.variable(observer("monthlyData")).define("monthlyData", ["d3","filteredFireData1"], _monthlyData);
  main.variable(observer("monthlyBarChart")).define("monthlyBarChart", ["viewType","Plot","monthlyData","seasonColors"], _monthlyBarChart);
  main.variable(observer("seasonalTrends")).define("seasonalTrends", ["d3","filteredFireData1"], _seasonalTrends);
  return main;
}
