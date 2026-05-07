const fs = require('fs');
const path = require('path');

// 1. Scan the current directory (since the script is inside the emojis folder)
const emojisDir = __dirname; 
const outputFile = path.join(__dirname, 'complete list.txt');

// 2. Data storage
const completedByCategory = {};
const allCompletedSlugs = new Set();
const relatedSources = {}; // This will track where each related emoji came from

// 3. Recursive function to find all .json files in all subfolders
function findJsonFiles(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    
    if (stat.isDirectory()) {
      findJsonFiles(filePath, fileList);
    } else if (filePath.endsWith('.json')) {
      fileList.push(filePath);
    }
  }
  return fileList;
}

// 4. Main execution function
function generateReport() {
  const jsonFiles = findJsonFiles(emojisDir);
  console.log(`Found ${jsonFiles.length} JSON files. Scanning...`);

  // Parse each JSON file
  jsonFiles.forEach(file => {
    try {
      const content = fs.readFileSync(file, 'utf-8');
      const data = JSON.parse(content);

      const slug = data.slug;
      const category = data.category || 'Uncategorized';
      const related = data.related_emojis || [];

      if (slug) {
        // Add to completed list
        allCompletedSlugs.add(slug);

        // Group by category
        if (!completedByCategory[category]) {
          completedByCategory[category] = [];
        }
        completedByCategory[category].push(slug);
      }

      // Track the related emojis and exactly which file asked for them
      if (Array.isArray(related)) {
        related.forEach(r => {
          if (!relatedSources[r]) {
            relatedSources[r] = new Set();
          }
          if (slug) {
            relatedSources[r].add(slug); // Log the source slug
          }
        });
      }

    } catch (error) {
      console.error(`⚠️ Error parsing ${file}:`, error.message);
    }
  });

  // 5. Find Missing Emojis (in related, but no JSON file exists)
  const missingEmojis = [];
  Object.keys(relatedSources).forEach(relatedSlug => {
    if (!allCompletedSlugs.has(relatedSlug)) {
      const sourcesArray = Array.from(relatedSources[relatedSlug]);
      missingEmojis.push({
        slug: relatedSlug,
        sources: sourcesArray.join(', ') // Combine multiple sources with a comma
      });
    }
  });

  // Sort missing emojis alphabetically
  missingEmojis.sort((a, b) => a.slug.localeCompare(b.slug));

  // 6. Build the output text document
  let outputText = "=========================================\n";
  outputText += "   COMPLETED EMOJIS (CATEGORY WISE)\n";
  outputText += "=========================================\n\n";

  // Sort categories alphabetically
  const sortedCategories = Object.keys(completedByCategory).sort();

  sortedCategories.forEach(category => {
    outputText += `[ ${category} ]\n`;
    // Sort emojis within the category alphabetically
    completedByCategory[category].sort().forEach(slug => {
      outputText += `  - ${slug}\n`;
    });
    outputText += "\n";
  });

  outputText += "=========================================\n";
  outputText += "   MISSING EMOJIS (TO BE CREATED)\n";
  outputText += "=========================================\n";
  outputText += "(These were mentioned in 'related_emojis' but have no JSON file yet)\n\n";

  if (missingEmojis.length > 0) {
    missingEmojis.forEach(item => {
      outputText += `  - ${item.slug} = ${item.sources}\n`;
    });
  } else {
    outputText += "  🎉 No missing related emojis! Everything is complete.\n";
  }

  // 7. Write to complete list.txt
  fs.writeFileSync(outputFile, outputText, 'utf-8');
  console.log(`✅ Success! Generated report at: ${outputFile}`);
  console.log(`You have completed ${allCompletedSlugs.size} emojis. You are missing ${missingEmojis.length} related emojis.`);
}

generateReport();