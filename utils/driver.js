
const { Builder } = require("selenium-webdriver");

const chrome = require("selenium-webdriver/chrome");
const firefox = require("selenium-webdriver/firefox");
const edge = require("selenium-webdriver/edge");

const { DOWNLOAD_DIR, ensureDownloadDir } = require("./downloads");

require("dotenv").config();

async function getDriver() {

    const browser =
        (process.env.BROWSER || "chrome").toLowerCase();

    ensureDownloadDir();

    console.log("Download directory:", DOWNLOAD_DIR);

    console.log("==========================================");
    console.log("Starting Browser:", browser);
    console.log("==========================================");

    let builder = new Builder();

    // =====================================================
    // CHROME
    // =====================================================

    if (browser === "chrome") {

        const options = new chrome.Options();

        options.addArguments(
            "--disable-notifications",
            "--disable-popup-blocking",
            "--disable-infobars",
            "--disable-dev-shm-usage",
            "--no-sandbox",
            "--window-size=1920,1080"
        );

        // Use persistent profile locally.
        // This profile must be the same one where you
        // accepted the WCS external application permission.
        if (process.env.CI !== "true") {

            const chromeProfile =
                process.env.CHROME_PROFILE ||
                "/home/ubuntu/.wcs-selenium-profile";

            options.addArguments(
                `--user-data-dir=${chromeProfile}`
            );

            console.log("Chrome profile:", chromeProfile);
        }

        // Run headless in GitHub Actions.
        if (process.env.CI === "true") {
            options.addArguments("--headless=new");
        }

        // Configure Chrome download directory.
        options.setUserPreferences({
            "download.default_directory": DOWNLOAD_DIR,
            "download.prompt_for_download": false,
            "download.directory_upgrade": true,
            "plugins.always_open_pdf_externally": true
        });

        builder
            .forBrowser("chrome")
            .setChromeOptions(options);
    }

    // =====================================================
    // FIREFOX
    // =====================================================

    else if (browser === "firefox") {

        const options = new firefox.Options();

        options.addArguments(
            "--width=1920",
            "--height=1080"
        );

        builder
            .forBrowser("firefox")
            .setFirefoxOptions(options);
    }

    // =====================================================
    // MICROSOFT EDGE
    // =====================================================

    else if (
        browser === "edge" ||
        browser === "msedge"
    ) {

        const options = new edge.Options();

        options.addArguments(
            "--start-maximized",
            "--disable-notifications",
            "--disable-popup-blocking",
            "--disable-infobars",
            "--disable-dev-shm-usage",
            "--no-sandbox"
        );

        builder
            .forBrowser("MicrosoftEdge")
            .setEdgeOptions(options);
    }

    else {

        throw new Error(
            `Unsupported browser: ${browser}. ` +
            `Use chrome, firefox or edge.`
        );
    }

    const driver = await builder.build();

    // =====================================================
    // TIMEOUTS
    // =====================================================

    await driver.manage().setTimeouts({
        implicit: 5000,
        pageLoad: 60000,
        script: 60000
    });

    // =====================================================
    // WINDOW SIZE
    // =====================================================

    try {
        if (process.env.CI === "true") {
            await driver.manage().window().setRect({
                width: 1920,
                height: 1080,
                x: 0,
                y: 0
            });
        } else {
            await driver.manage().window().maximize();
        }
    } catch (error) {
        console.warn(
            "Could not set browser window size:",
            error.message
        );
    }

    console.log(
        `✓ ${browser.toUpperCase()} browser started successfully.`
    );

    return driver;
}

module.exports = getDriver;
