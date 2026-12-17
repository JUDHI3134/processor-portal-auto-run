
const { Builder } = require("selenium-webdriver");

const chrome = require("selenium-webdriver/chrome");
const firefox = require("selenium-webdriver/firefox");
const edge = require("selenium-webdriver/edge");

const path = require("path");
const os = require("os");
const fs = require("fs");

const { DOWNLOAD_DIR, ensureDownloadDir } = require("./downloads");

require("dotenv").config();

// =====================================================
// GET DRIVER
// =====================================================

async function getDriver() {

    const browser = (
        process.env.BROWSER || "chrome"
    ).toLowerCase();

    const isCI = process.env.CI === "true";

    ensureDownloadDir();

    console.log("Download directory:", DOWNLOAD_DIR);

    console.log("==========================================");
    console.log("Starting Browser:", browser);
    console.log("Operating System:", os.platform());
    console.log("Execution Mode:", isCI ? "CI / GitHub Actions" : "Local");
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
            "--window-size=1920,1080"
        );

        // Linux CI requires no-sandbox in many environments.
        if (os.platform() === "linux" && isCI) {
            options.addArguments("--no-sandbox");
        }

        // =============================================
        // CHROME PROFILE - CROSS PLATFORM
        // =============================================

        if (!isCI) {

            const chromeProfile = process.env.CHROME_PROFILE
                ? path.resolve(process.env.CHROME_PROFILE)
                : path.join(
                    os.homedir(),
                    ".wcs-selenium-profile"
                );

            // Create profile directory if not available.
            fs.mkdirSync(chromeProfile, {
                recursive: true
            });

            options.addArguments(
                `--user-data-dir=${chromeProfile}`
            );

            console.log("Chrome profile:", chromeProfile);
        }

        // =============================================
        // HEADLESS MODE - GITHUB ACTIONS
        // =============================================

        if (isCI) {
            options.addArguments("--headless=new");
        }

        // =============================================
        // DOWNLOAD CONFIGURATION
        // =============================================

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

        if (isCI) {
            options.addArguments("--headless");
        }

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
            "--disable-notifications",
            "--disable-popup-blocking",
            "--disable-infobars",
            "--window-size=1920,1080"
        );

        if (os.platform() === "linux" && isCI) {
            options.addArguments("--no-sandbox");
            options.addArguments("--disable-dev-shm-usage");
        }

        if (isCI) {
            options.addArguments("--headless=new");
        }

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

    // =====================================================
    // BUILD DRIVER
    // =====================================================

    const driver = await builder.build();

    try {

        // =============================================
        // TIMEOUTS
        // =============================================

        await driver.manage().setTimeouts({

            implicit: 5000,

            pageLoad: 60000,

            script: 60000

        });

        // =============================================
        // WINDOW SIZE
        // =============================================

        if (!isCI) {

            try {
                await driver.manage().window().maximize();
            } catch (error) {
                console.warn(
                    "Could not maximize browser:",
                    error.message
                );
            }

        } else {

            await driver.manage().window().setRect({
                width: 1920,
                height: 1080,
                x: 0,
                y: 0
            });

        }

        console.log(
            `✓ ${browser.toUpperCase()} browser started successfully.`
        );

        return driver;

    } catch (error) {

        await driver.quit().catch(() => {});

        throw error;
    }
}

module.exports = getDriver;
