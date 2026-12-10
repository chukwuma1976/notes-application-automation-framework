import test from "@playwright/test";
import { deleteUser, loginAndRetrieveToken, registerUser } from "../../utils/apiHelpers";
import { generateUserRegistrationData } from "../../data/user-credentials";
import { NotesPage } from "../../pages/NotesPage";
import { blockPopups } from "../../utils/blockPopups";

test.describe("Route interception demonstration", { tag: "@regression" }, () => {

    let notesPage: NotesPage;
    let token: string;

    test.beforeEach(async ({ browser, request }) => {

        // API generated user data
        const { name, email, password } = generateUserRegistrationData();
        await registerUser(request, name, email, password);

        // API login to retrieve token and create an array of notes for the user
        token = await loginAndRetrieveToken(request, email, password);

        // API assisted login to avoid UI login and speed up the test
        const context = await browser.newContext();

        await context.addInitScript((token: string) => {
            localStorage.setItem('token', token);
        }, token);

        const page = await context.newPage();

        await blockPopups(page);
        notesPage = new NotesPage(page);
    })

    test("Mock GET /notes response which returns three notes", async () => {
        // create an array of notes for mocking the GET /notes response
        const newNotes = [
            { id: "1", title: "Note 1", description: "Description for Work note using API mocking", category: "Work", completed: false },
            { id: "2", title: "Note 2", description: "Description for Personal note using API mocking", category: "Personal", completed: true },
            { id: "3", title: "Note 3", description: "Description for Home note using API mocking", category: "Home", completed: false }
        ];

        // Intercept the GET /notes request and mock the response with the newNotes array
        const page = notesPage['page']; // Access the private page property of the NotesPage instance
        await page.route("**/api/notes", async (route) => {
            await route.fulfill({
                status: 200,
                headers: {
                    "content-type": "application/json"
                },
                body: JSON.stringify({
                    "success": true,
                    "message": "Notes successfully retrieved",
                    "data": newNotes
                })
            });
        });

        //Navigate to All notes category and confirm that all created notes exist
        await notesPage.navigateToNotesPage();
        await notesPage.navigateToCategory("All");
        await new Promise(resolve => setTimeout(resolve, 5000));
        for (const note of newNotes) {
            await notesPage.confirmNoteExists(note.title, note.description);
        }
    })

    test("Mock GET /notes response which returns a server error", async () => {
        // Intercept the GET /notes request and mock the response with a 500 server error
        const page = notesPage['page']; // Access the private page property of the NotesPage instance
        await page.route("**/api/notes", async (route) => {
            await route.fulfill({
                status: 500,
                headers: {
                    "content-type": "application/json"
                },
                body: JSON.stringify({
                    "success": false,
                    "message": "Internal server error",
                    "data": null
                })
            });
        });

        //Navigate to All notes category and note absence of notes due to server error
        await notesPage.navigateToNotesPage();
        await notesPage.navigateToCategory("All");
    })

    test("Simulate network delay for request to GET /notes", async () => {
        // Intercept the GET /notes request and add a delay to the response
        const page = notesPage['page']; // Access the private page property of the NotesPage instance
        await page.route("**/api/notes", async (route) => {
            await new Promise(resolve => setTimeout(resolve, 5000)); // 5 second delay
            await route.fulfill({
                status: 200,
                headers: {
                    "content-type": "application/json"
                },
                body: JSON.stringify({
                    "success": true,
                    "message": "Notes successfully retrieved",
                    "data": []
                })
            });
        });

        //Navigate to All notes category and confirm that all created notes exist
        await notesPage.navigateToNotesPage();
        await notesPage.confirmSpinnerIsVisible();
        await new Promise(resolve => setTimeout(resolve, 5000)); // 5 second delay until spinner disappears
        await notesPage.confirmSpinnerIsNotVisible();
    })

    test("Simulate network failure for request to GET /notes", async () => {
        // Intercept the GET /notes request and abort the request
        const page = notesPage['page']; // Access the private page property of the NotesPage instance
        await page.route("**/api/notes", async (route) => {
            await route.abort();
        });

        //Navigate to notes page and confirm that the spinner is visible due to network failure
        await notesPage.navigateToNotesPage();
        await notesPage.confirmSpinnerIsVisible();
    })

    test("Simulate a very large response for request to GET /notes", async () => {
        // create a very large array of notes for mocking the GET /notes response
        const newNotes: { id: string; title: string; description: string; category: string; completed: boolean; }[] = [];
        for (let i = 0; i < 1000; i++) {
            newNotes.push({ id: `${i}`, title: `Note ${i}`, description: `Description for note ${i} using API mocking`, category: "Work", completed: false });
        }

        // Intercept the GET /notes request and mock the response with the newNotes array
        const page = notesPage['page']; // Access the private page property of the NotesPage instance
        await page.route("**/api/notes", async (route) => {
            await route.fulfill({
                status: 200,
                headers: {
                    "content-type": "application/json"
                },
                body: JSON.stringify({
                    "success": true,
                    "message": "Notes successfully retrieved",
                    "data": newNotes
                })
            });
        });

        //Navigate to notes page and confirm that the large response is displayed
        await notesPage.navigateToNotesPage();
        await notesPage.navigateToCategory("All");

        // Confirm that the last note in the large response exists
        await notesPage.confirmNoteExists(newNotes[newNotes.length - 1].title, newNotes[newNotes.length - 1].description);

    })

    test.afterEach(async ({ request }) => {
        // Delete registered user after each test
        await deleteUser(request, token);
    })
})
