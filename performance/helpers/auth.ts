import http from 'k6/http';
import { check } from 'k6';

export const BASE_URL =
    __ENV.BASE_URL || 'https://practice.expandtesting.com/notes/api';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export interface TestUser {
    name: string;
    email: string;
    password: string;
}

function randomString(length: number): string {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let out = '';
    for (let i = 0; i < length; i++) {
        out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
}

/** Generates a unique name, email and password for a throwaway test user. */
export function generateUser(): TestUser {
    const id = `${Date.now().toString(36)}${randomString(5)}`;
    return {
        name: `k6user${id}`,
        email: `k6user.${id}@example.com`,
        password: `Pw!${randomString(12)}`,
    };
}

export function registerUser(name: string, email: string, password: string): void {
    const response = http.post(
        `${BASE_URL}/users/register`,
        JSON.stringify({ name, email, password }),
        { headers: JSON_HEADERS, tags: { name: 'setup: POST /users/register' } }
    );

    const ok = check(response, {
        'register status is 201': (r: any) => r.status === 201,
        'register message is correct': (r: any) =>
            r.json('message') === 'User account created successfully',
    });

    if (!ok) {
        throw new Error(
            `${name} could not be registered (status ${response.status}): ${response.body}`
        );
    }
    console.log(`${name} has been registered.`);
}

export function loginAndRetrieveToken(email: string, password: string): string {
    const response = http.post(
        `${BASE_URL}/users/login`,
        JSON.stringify({ email, password }),
        { headers: JSON_HEADERS, tags: { name: 'setup: POST /users/login' } }
    );

    const ok = check(response, {
        'login status is 200': (r: any) => r.status === 200,
        'login returns a token': (r: any) => !!r.json('data.token'),
    });

    if (!ok) {
        throw new Error(`Login failed (status ${response.status}): ${response.body}`);
    }
    return response.json('data.token') as string;
}

/** Creates one note and returns its id. Used to seed data so GET /notes has something to return. */
export function createNote(token: string, index: number): string {
    const response = http.post(
        `${BASE_URL}/notes`,
        JSON.stringify({
            title: `k6 seed note ${index}`,
            description: 'Seed note created by the k6 performance test setup.',
            category: 'Home',
        }),
        {
            headers: { ...JSON_HEADERS, 'x-auth-token': token },
            tags: { name: 'setup: POST /notes' },
        }
    );

    const ok = check(response, {
        'create note status is 200 or 201': (r: any) => r.status === 200 || r.status === 201,
    });

    if (!ok) {
        throw new Error(`Note creation failed (status ${response.status}): ${response.body}`);
    }
    return response.json('data.id') as string;
}

/** Removes the throwaway user (and its notes) after the test finishes. */
export function deleteUser(token: string): void {
    const response = http.del(`${BASE_URL}/users/delete-account`, null, {
        headers: { 'x-auth-token': token },
        tags: { name: 'teardown: DELETE /users/delete-account' },
    });

    const ok = check(response, {
        'delete user status is 200': (r: any) => r.status === 200,
    });

    if (!ok) {
        console.error(`User could not be deleted (status ${response.status}): ${response.body}`);
        return;
    }
    console.log('User deleted');
}