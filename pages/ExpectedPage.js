const { By, until } = require("selenium-webdriver");

class ExpectedPage {
  constructor(driver) {
    this.driver = driver;

    // Expected page URL
    this.expectedUrl = "https://wcsstestclient.azurewebsites.net/p/expected";

    // Main process table
    this.processTable = By.css("table.process-table");

    // Order ID cells
    this.orderIdCells = By.css(
      "table.process-table tbody tr td[data-toggle='tab']",
    );

    // Save & Process button
    this.saveAndProcessButton = By.xpath(
      "//button[contains(normalize-space(), 'Save & Process')]",
    );

    // WCS loading spinner
    this.loadingSpinner = By.css(
      ".loading-spiner-holder.theme-loading-spiner-holder",
    );

    // Processing tracker
    this.processingTracker = By.css("ul.trackerWrapper-exp");

    // Visible processing step names
    this.processingStepNames = By.xpath(
      "//ul[contains(@class,'trackerWrapper-exp')]" +
        "//li[contains(@id,'docStop')]" +
        "//div[contains(@class,'stopNames') " +
        "and not(contains(@class,'ng-hide'))]",
    );
  }

  // ==========================================
  // OPEN EXPECTED PAGE
  // ==========================================

  async open() {
    await this.driver.get(this.expectedUrl);
    await this.waitForPage();
  }

  // ==========================================
  // WAIT FOR WCS LOADING TO FINISH
  // ==========================================

  async waitForLoadingToFinish() {
    await this.driver.wait(async () => {
      try {
        const spinners = await this.driver.findElements(this.loadingSpinner);

        if (spinners.length === 0) {
          return true;
        }

        for (const spinner of spinners) {
          try {
            if (await spinner.isDisplayed()) {
              return false;
            }
          } catch (error) {
            continue;
          }
        }

        return true;
      } catch (error) {
        return false;
      }
    }, 120000);
  }

  // ==========================================
  // WAIT FOR EXPECTED PAGE
  // ==========================================

  async waitForPage() {
    await this.driver.wait(until.urlContains("/p/expected"), 120000);

    await this.driver.wait(until.elementLocated(this.processTable), 120000);

    await this.waitForLoadingToFinish();

    // Wait until the Expected table has a real, stable top Order ID.
    // The table is Angular-rendered/virtualized, so a single numeric cell
    // can appear before the final table render has settled.
    let previousTopOrderId = null;
    let stableReads = 0;

    await this.driver.wait(async () => {
      try {
        const cells = await this.driver.findElements(this.orderIdCells);
        let currentTopOrderId = null;

        for (const cell of cells) {
          try {
            if (!(await cell.isDisplayed())) continue;
            const text = (await cell.getText()).replace(/\s+/g, " ").trim();
            if (/^\d+$/.test(text)) {
              currentTopOrderId = text;
              break;
            }
          } catch (error) {
            // A virtualized row may be re-rendered while the table loads.
          }
        }

        if (!currentTopOrderId) {
          previousTopOrderId = null;
          stableReads = 0;
          return false;
        }

        if (currentTopOrderId === previousTopOrderId) {
          stableReads += 1;
        } else {
          previousTopOrderId = currentTopOrderId;
          stableReads = 1;
        }

        return stableReads >= 3;
      } catch (error) {
        previousTopOrderId = null;
        stableReads = 0;
        return false;
      }
    }, 120000, "Expected table did not finish rendering a stable top Order ID");

    await this.driver.sleep(1000);
  }

  // ==========================================
  // GET TOP ORDER ID
  // ==========================================

  async getTopOrderId() {
    await this.waitForPage();

    const cells = await this.driver.findElements(this.orderIdCells);

    for (const cell of cells) {
      try {
        const text = (await cell.getText()).trim();

        if (/^\d+$/.test(text)) {
          return text;
        }
      } catch (error) {
        continue;
      }
    }

    throw new Error("Expected page loaded, but no numeric Order ID was found.");
  }


  // ==========================================
  // GET COUNTRY FOR A SPECIFIC EXPECTED ORDER
  //
  // Reads the Country column from the same table row
  // as the requested Order ID. This avoids assuming
  // every order is for Afghanistan.
  // ==========================================

  async getCountryForOrder(orderId) {
    await this.waitForPage();

    const country = await this.driver.wait(async () => {
      try {
        return await this.driver.executeScript((requestedOrderId) => {
          const table = document.querySelector("table.process-table");
          if (!table) return null;

          const headerRows = Array.from(
            table.querySelectorAll("thead tr")
          );
          const headerCells = headerRows.flatMap((row) =>
            Array.from(row.querySelectorAll("th, td"))
          );

          const countryIndex = headerCells.findIndex((cell) =>
            (cell.innerText || cell.textContent || "")
              .replace(/\s+/g, " ")
              .trim()
              .toLowerCase() === "country"
          );

          if (countryIndex < 0) return null;

          const rows = Array.from(table.querySelectorAll("tbody tr"));
          const matchingRow = rows.find((row) =>
            Array.from(row.querySelectorAll("td[data-toggle='tab']")).some(
              (cell) =>
                (cell.innerText || cell.textContent || "").trim() ===
                String(requestedOrderId)
            )
          );

          if (!matchingRow) return null;

          const cells = Array.from(matchingRow.querySelectorAll("td"));
          const value = cells[countryIndex]
            ? (cells[countryIndex].innerText ||
               cells[countryIndex].textContent || "")
                .replace(/\s+/g, " ")
                .trim()
            : "";

          return value && value.toLowerCase() !== "country" ? value : null;
        }, String(orderId));
      } catch (error) {
        return null;
      }
    }, 30000, `Could not read Country for Expected Order ID ${orderId}`);

    if (!country) {
      throw new Error(
        `Country was not found in the Expected table row for Order ID ${orderId}.`
      );
    }

    return country;
  }

  // ==========================================
  // CLICK ORDER ID
  // ==========================================

  async clickOrderId(orderId) {
    const targetOrderId = String(orderId).trim();
    if (!/^\d+$/.test(targetOrderId)) {
      throw new Error(`Invalid Expected Order ID: ${targetOrderId}`);
    }

    const orderIdLocator = By.xpath(
      `//table[contains(concat(' ', normalize-space(@class), ' '), ' process-table ')]` +
        `//tbody//tr//td[@data-toggle='tab' and normalize-space()='${targetOrderId}']`,
    );

    // Do not assume the automatically displayed details pane proves that
    // the desired top-row click has happened. Explicitly click the ID cell
    // and verify the Order# shown in the details pane matches this ID.
    await this.waitForPage();
    await this.waitForLoadingToFinish();

    const clickAndCheckSelection = async (useJavaScriptClick = false) => {
      const cell = await this.driver.wait(
        until.elementLocated(orderIdLocator),
        60000,
      );
      await this.driver.wait(until.elementIsVisible(cell), 30000);
      await this.driver.executeScript(
        "arguments[0].scrollIntoView({block:'center', inline:'nearest'});",
        cell,
      );
      await this.waitForLoadingToFinish();

      // Re-find after scrolling because the virtual repeater may replace rows.
      const freshCell = await this.driver.findElement(orderIdLocator);
      if (useJavaScriptClick) {
        await this.driver.executeScript("arguments[0].click();", freshCell);
      } else {
        await freshCell.click();
      }

      return await this.driver.wait(async () => {
        try {
          const detailOrderId = await this.driver.executeScript(() => {
            const text = (document.body.innerText || "").replace(/\s+/g, " ");
            const match = text.match(/Order\s*#\s*:\s*(\d+)/i);
            return match ? match[1] : null;
          });
          return detailOrderId === targetOrderId;
        } catch (error) {
          return false;
        }
      }, 30000).catch(() => false);
    };

    let selected = false;
    try {
      selected = await clickAndCheckSelection(false);
    } catch (error) {
      console.warn(`Normal click attempt failed for ${targetOrderId}: ${error.message}`);
    }

    if (!selected) {
      console.warn(
        `Order ${targetOrderId} was not confirmed in the details pane after normal click. Retrying with JavaScript click.`,
      );
      selected = await clickAndCheckSelection(true);
    }

    if (!selected) {
      const diagnostics = await this.driver.executeScript((expectedId) => {
        const bodyText = (document.body.innerText || "").replace(/\s+/g, " ");
        const match = bodyText.match(/Order\s*#\s*:\s*(\d+)/i);
        return {
          expectedOrderId: expectedId,
          selectedOrderIdInDetails: match ? match[1] : null,
          currentUrl: location.href,
          orderIdCellFound: !!Array.from(document.querySelectorAll("table.process-table td[data-toggle='tab']"))
            .find((cell) => (cell.innerText || "").trim() === expectedId),
        };
      }, targetOrderId);
      throw new Error(
        `Clicked Expected Order ID ${targetOrderId}, but the details pane did not confirm that order. Diagnostics: ${JSON.stringify(diagnostics)}`,
      );
    }

    console.log(`Expected top Order ID ${targetOrderId} was clicked and confirmed in Document Details.`);
    await this.waitForOrderDetails(targetOrderId);
  }

  // ==========================================
  // WAIT FOR ORDER DETAILS
  // ==========================================

  async waitForOrderDetails(expectedOrderId = null) {
    await this.driver.wait(
      until.elementLocated(this.saveAndProcessButton),
      120000,
    );

    await this.driver.wait(
      until.elementIsVisible(
        await this.driver.findElement(this.saveAndProcessButton),
      ),
      30000,
    );

    await this.waitForLoadingToFinish();

    if (expectedOrderId !== null) {
      const expected = String(expectedOrderId).trim();
      await this.driver.wait(async () => {
        try {
          const selectedId = await this.driver.executeScript(() => {
            const text = (document.body.innerText || "").replace(/\s+/g, " ");
            const match = text.match(/Order\s*#\s*:\s*(\d+)/i);
            return match ? match[1] : null;
          });
          return selectedId === expected;
        } catch (error) {
          return false;
        }
      }, 60000, `Document Details did not show Order# ${expected}`);
    }

    await this.driver.sleep(1000);
  }

  // ==========================================
  // GET DOC ID
  // ==========================================

  async getDocId() {
    await this.waitForOrderDetails();

    return await this.driver.wait(async () => {
      try {
        const pageText = String(
          await this.driver.executeScript(
            "return document.body.innerText || '';",
          ),
        ).replace(/\s+/g, " ");

        const match = pageText.match(/Doc\s*#\s*:\s*(\d+)/i);

        if (match) {
          return match[1];
        }

        return false;
      } catch (error) {
        return false;
      }
    }, 120000);
  }

  // ==========================================
  // VERIFY ORDER DETAILS
  //
  // Only:
  // Order ID
  // Doc ID
  // Country
  // ==========================================

  async verifyOrderDetails({ orderId, docId, country }) {
    await this.waitForOrderDetails();

    await this.driver.wait(async () => {
      try {
        const pageText = String(
          await this.driver.executeScript(
            "return document.body.innerText || '';",
          ),
        ).replace(/\s+/g, " ");

        const text = pageText.toLowerCase();

        return (
          text.includes(String(orderId).toLowerCase()) &&
          text.includes(String(docId).toLowerCase()) &&
          text.includes(String(country).toLowerCase())
        );
      } catch (error) {
        return false;
      }
    }, 120000);

    return true;
  }

  // ==========================================
  // GET PROCESSING STEPS FROM EXPECTED TRACKER
  //
  // IMPORTANT:
  // Steps are read from the actual Expected page.
  // Nothing is hard-coded.
  // ==========================================

  async getProcessingStepsFromOrder() {
    await this.waitForOrderDetails();

    // Wait until tracker is displayed
    await this.driver.wait(
      until.elementLocated(this.processingTracker),
      120000,
    );

    // Wait until at least one visible step exists
    await this.driver.wait(async () => {
      try {
        const elements = await this.driver.findElements(
          this.processingStepNames,
        );

        for (const element of elements) {
          try {
            if (await element.isDisplayed()) {
              const text = (await element.getText())
                .replace(/\s+/g, " ")
                .trim();

              if (text) {
                return true;
              }
            }
          } catch (error) {
            continue;
          }
        }

        return false;
      } catch (error) {
        return false;
      }
    }, 120000);

    const elements = await this.driver.findElements(this.processingStepNames);

    const steps = [];

    for (const element of elements) {
      try {
        if (!(await element.isDisplayed())) {
          continue;
        }

        const text = (await element.getText()).replace(/\s+/g, " ").trim();

        if (!text) {
          continue;
        }

        if (!steps.includes(text)) {
          steps.push(text);
        }
      } catch (error) {
        continue;
      }
    }

    if (steps.length === 0) {
      throw new Error(
        "No processing steps were found in the Expected page tracker.",
      );
    }

    return steps;
  }

  // ==========================================
  // GET PROCESSING STEP COUNT
  // ==========================================

  async getProcessingStepCount() {
    const steps = await this.getProcessingStepsFromOrder();

    return steps.length;
  }


// Check whether the exact Order ID is still present in Expected.
async isOrderInExpected(orderId) {
  const targetOrderId = String(orderId).trim();

  const orderRowLocator = By.xpath(
      `//table[contains(@class,'process-table')]//tbody//tr[` +
      `.//td[@data-toggle='tab' and normalize-space()='${targetOrderId}']` +
      `]`
  );

  const rows = await this.driver.findElements(orderRowLocator);

  for (const row of rows) {
      try {
          if (await row.isDisplayed()) {
              return true;
          }
      } catch (error) {
          // Ignore stale rows and continue checking.
      }
  }

  return false;
}

// Wait until the exact Order ID disappears from Expected.
// Returns false if it is still present after the timeout.
async waitForOrderToLeaveExpected(orderId, timeout = 45000) {
  const targetOrderId = String(orderId).trim();

  try {
      await this.driver.wait(async () => {
          const stillPresent =
              await this.isOrderInExpected(targetOrderId);

          return !stillPresent;
      }, timeout, `Order ${targetOrderId} is still in Expected.`);
      
      console.log(
          `Order ${targetOrderId} successfully left Expected.`
      );

      return true;
  } catch (error) {
      const stillPresent =
          await this.isOrderInExpected(targetOrderId);

      console.log(
          stillPresent
              ? `Order ${targetOrderId} is STILL in Expected.`
              : `Order ${targetOrderId} is no longer in Expected.`
      );

      return !stillPresent;
  }
}


//   async clickSaveAndProcess(orderId) {
//     const targetOrderId = orderId ? String(orderId).trim() : null;

//     console.log(
//         `Preparing to click Save & Process${targetOrderId ? ` for Order ID: ${targetOrderId}` : ""}`
//     );

//     // STEP 1: Wait for the Save & Process button
//     let button = await this.driver.wait(
//         until.elementLocated(this.saveAndProcessButton),
//         120000
//     );

//     await this.driver.wait(
//         until.elementIsVisible(button),
//         30000
//     );

//     await this.driver.wait(
//         until.elementIsEnabled(button),
//         30000
//     );

//     // STEP 2: Scroll to the button
//     await this.driver.executeScript(
//         "arguments[0].scrollIntoView({block:'center'});",
//         button
//     );

//     await this.waitForLoadingToFinish();
//     await this.driver.sleep(1000);

//     // STEP 3: Locate the button again
//     button = await this.driver.wait(
//         until.elementLocated(this.saveAndProcessButton),
//         60000
//     );

//     await this.driver.wait(
//         until.elementIsVisible(button),
//         30000
//     );

//     await this.driver.wait(
//         until.elementIsEnabled(button),
//         30000
//     );

//     // STEP 4: Verify button details
//     const buttonInfo = await this.driver.executeScript(
//         (element) => ({
//             text: (element.innerText || "").trim(),
//             handler: element.getAttribute("ng-click"),
//             disabled: element.disabled,
//             visible: element.getClientRects().length > 0
//         }),
//         button
//     );

//     console.log(
//         "SAVE & PROCESS BUTTON:",
//         JSON.stringify(buttonInfo, null, 2)
//     );

//     if (
//         buttonInfo.disabled ||
//         !buttonInfo.visible ||
//         !buttonInfo.handler ||
//         !buttonInfo.handler.includes("saveandprocess")
//     ) {
//         throw new Error("Save & Process button is not ready.");
//     }

//     // STEP 5: Click exactly once
//     console.log(
//         `CLICKING SAVE & PROCESS ONCE${targetOrderId ? ` FOR ORDER ${targetOrderId}` : ""}`
//     );

//     try {
//         await button.click();
//     } catch (error) {
//         console.error("Normal click failed:", error.message);

//         const freshButton = await this.driver.wait(
//             until.elementLocated(this.saveAndProcessButton),
//             60000
//         );

//         await this.driver.wait(
//             until.elementIsVisible(freshButton),
//             30000
//         );

//         await this.driver.wait(
//             until.elementIsEnabled(freshButton),
//             30000
//         );

//         await this.driver.executeScript(
//             "arguments[0].click();",
//             freshButton
//         );
//     }

//     console.log("Save & Process click completed.");

//     // STEP 6: Wait for application processing
//     await this.driver.sleep(10000);
//     await this.waitForLoadingToFinish();

//     console.log(
//         `Save & Process action completed${targetOrderId ? ` for Order ID ${targetOrderId}` : ""}.`
//     );

//     return true;
// }


async clickSaveAndProcess(orderId) {
  const targetOrderId = String(orderId).trim();

  console.log(
      `Preparing Save & Process for Order ID: ${targetOrderId}`
  );

  // Confirm that the correct order is still in Expected.
  const orderPresent =
      await this.isOrderInExpected(targetOrderId);

  if (!orderPresent) {
      throw new Error(
          `Order ${targetOrderId} is not present in Expected before Save & Process.`
      );
  }

  await this.waitForLoadingToFinish();

  let button = await this.driver.wait(
      until.elementLocated(this.saveAndProcessButton),
      120000
  );

  await this.driver.wait(
      until.elementIsVisible(button),
      30000
  );

  await this.driver.wait(
      until.elementIsEnabled(button),
      30000
  );

  await this.driver.executeScript(
      "arguments[0].scrollIntoView({block:'center'});",
      button
  );

  await this.waitForLoadingToFinish();

  // Re-locate the button after scrolling and loading.
  button = await this.driver.wait(
      until.elementLocated(this.saveAndProcessButton),
      60000
  );

  await this.driver.wait(
      until.elementIsVisible(button),
      30000
  );

  await this.driver.wait(
      until.elementIsEnabled(button),
      30000
  );

  const buttonInfo = await this.driver.executeScript(
      (element) => ({
          text: (element.innerText || "").trim(),
          handler: element.getAttribute("ng-click"),
          disabled: element.disabled,
          visible: element.getClientRects().length > 0
      }),
      button
  );

  console.log(
      "SAVE & PROCESS BUTTON:",
      JSON.stringify(buttonInfo, null, 2)
  );

  if (
      buttonInfo.disabled ||
      !buttonInfo.visible ||
      !buttonInfo.handler ||
      !buttonInfo.handler.includes("saveandprocess")
  ) {
      throw new Error(
          `Save & Process button is not ready for Order ${targetOrderId}.`
      );
  }

  console.log(
      `CLICKING SAVE & PROCESS FOR ORDER: ${targetOrderId}`
  );

  // Click only once in this method.
  // The test case controls any subsequent retry after checking both queues.
  await button.click();

  console.log(
      `Save & Process click completed for Order ${targetOrderId}.`
  );

  await this.waitForLoadingToFinish();

  return true;
}


  

}

module.exports = ExpectedPage;