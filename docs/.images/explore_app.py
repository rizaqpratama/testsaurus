from playwright.sync_api import sync_playwright
import os

output_dir = "C:/Users/Rizaq/works/qa/tools/testsaurus/docs/.images"
os.makedirs(output_dir, exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=False)  # headed mode
    context = browser.new_context(viewport={"width": 1400, "height": 900})
    page = context.new_page()

    print("=== Navigating to localhost:3000 ===")
    page.goto('http://localhost:3000')
    page.wait_for_load_state('networkidle')

    # Check URL - are we at login?
    url = page.url
    print(f"Current URL: {url}")

    # Check for Auth0 login form
    page.screenshot(path=f"{output_dir}/01_initial.png", full_page=True)

    # Check what's on the page
    title = page.title()
    print(f"Page title: {title}")

    # Check for login form elements
    try:
        email_input = page.locator('input[type="email"], input[name="email"]').first
        email_visible = email_input.is_visible() if email_input else False
        print(f"Email input visible: {email_visible}")
    except:
        print("No email input found")

    print("\nPlease log in manually if needed...")
    print("Screenshot saved at: 01_initial.png")

    browser.close()