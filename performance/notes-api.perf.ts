import http from 'k6/http';
import { check, sleep } from 'k6';
import type { Options } from 'k6/options';
import {
    BASE_URL,
    generateUser,
    registerUser,
    loginAndRetrieveToken,
    createNote,
    deleteUser,
} from './helpers/auth.ts';

/**
 * Run with:  k6 run -e PROFILE=smoke|load|stress performance/notes-api.perf.ts
 *
 * smoke  - 1 user, 30s. Proves the script and API work before adding load.
 * load   - ramp to 10 concurrent users and hold. Expected everyday traffic.
 * stress - keep stepping the user count up to find where performance degrades.
 */
const PROFILES: Record<string, Partial<Options>> = {
    smoke: {
        vus: 1,
        duration: '30s',
    },
    load: {
        stages: [
            { duration: '1m', target: 10 }, // ramp up
            { duration: '3m', target: 10 }, // hold steady
            { duration: '30s', target: 0 }, // ramp down
        ],
    },
    stress: {
        stages: [
            { duration: '1m', target: 10 },
            { duration: '1m', target: 20 },
            { duration: '1m', target: 40 },
            { duration: '30s', target: 0 },
        ],
    },
};

const profile = __ENV.PROFILE || 'smoke';
if (!PROFILES[profile]) {
    throw new Error(`Unknown PROFILE "${profile}". Use: ${Object.keys(PROFILES).join(', ')}`);
}

export const options: Options = {
    ...PROFILES[profile],
    // Thresholds are scoped to the endpoints under test (via the "name" tag),
    // so setup/teardown requests don't skew the pass/fail result.
    thresholds: {
        'http_req_failed{name:GET /notes}': ['rate<0.01'],
        'http_req_duration{name:GET /notes}': ['p(95)<300', 'p(99)<1000'],
        'http_req_failed{name:GET /notes/:id}': ['rate<0.01'],
        'http_req_duration{name:GET /notes/:id}': ['p(95)<300', 'p(99)<1000'],
        checks: ['rate>0.99'],
    },
};

interface SetupData {
    token: string;
    noteId: string;
}

const SEED_NOTES = 10;

// Runs once before the test: one shared user, one token, a few seed notes.
export function setup(): SetupData {
    const user = generateUser();
    registerUser(user.name, user.email, user.password);
    const token = loginAndRetrieveToken(user.email, user.password);

    let noteId = '';
    for (let i = 1; i <= SEED_NOTES; i++) {
        const id = createNote(token, i);
        if (i === 1) noteId = id;
    }
    return { token, noteId };
}

// Runs repeatedly for every virtual user.
export default function (data: SetupData) {
    const headers = { 'x-auth-token': data.token };

    const listResponse = http.get(`${BASE_URL}/notes`, {
        headers,
        tags: { name: 'GET /notes' },
    });
    check(listResponse, {
        'GET /notes status is 200': (r: any) => r.status === 200,
        'GET /notes returns an array': (r: any) =>
            r.status === 200 && Array.isArray(r.json('data')),
    });

    sleep(1); // think time: a real user pauses between actions

    const detailResponse = http.get(`${BASE_URL}/notes/${data.noteId}`, {
        headers,
        tags: { name: 'GET /notes/:id' },
    });
    check(detailResponse, {
        'GET /notes/:id status is 200': (r: any) => r.status === 200,
    });

    sleep(1);
}

// Runs once after the test: remove the throwaway user and its notes.
export function teardown(data: SetupData) {
    deleteUser(data.token);
}