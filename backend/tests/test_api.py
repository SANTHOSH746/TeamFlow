from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from urllib.parse import parse_qs, urlsplit

import jwt
import pytest

API = "/api/v1"
ORIGIN_HEADERS = {"Origin": "http://teamflow.test", "X-TeamFlow-CSRF": "1"}
PASSWORD = "unit-test-passphrase"


def call(client, method, path, expected, **kwargs):
    response = client.request(method, API + path, **kwargs)
    assert response.status_code == expected, response.text
    return response.json() if response.content else None


def register(client, name):
    email = f"{name.lower()}@example.test"
    data = call(
        client, "POST", "/auth/register", 201, json={"name": name, "email": email, "password": PASSWORD}
    )
    return data["user"], {"Authorization": f"Bearer {data['access_token']}"}


def invite(client, wid, admin, role, recipient):
    invitation = call(
        client, "POST", f"/workspaces/{wid}/invitations", 201, json={"role": role}, headers=admin
    )
    token = parse_qs(urlsplit(invitation["url"]).query)["token"][0]
    assert call(client, "POST", "/workspaces/join", 200, json={"token": token}, headers=recipient) == {
        "workspace_id": wid
    }
    return token


@pytest.fixture
def workspace(client):
    user, admin = register(client, "Admin")
    manager, manager_headers = register(client, "Manager")
    dev, developer = register(client, "Developer")
    _, outsider = register(client, "Outsider")
    wid = call(client, "POST", "/workspaces", 201, json={"name": "Example"}, headers=admin)["id"]
    invite(client, wid, admin, "manager", manager_headers)
    invite(client, wid, admin, "developer", developer)
    pid = call(
        client,
        "POST",
        f"/projects?workspace_id={wid}",
        201,
        json={"name": "Release prep", "status": "Active", "member_ids": [dev["id"]]},
        headers=manager_headers,
    )["id"]
    return {
        "workspace_id": wid,
        "project_id": pid,
        "admin": admin,
        "manager": manager_headers,
        "developer": developer,
        "outsider": outsider,
        "developer_id": dev["id"],
        "admin_id": user["id"],
        "manager_id": manager["id"],
    }


def create_task(client, workspace, **values):
    payload = {"title": "Ship release", "assignee_id": workspace["developer_id"], **values}
    return call(
        client,
        "POST",
        f"/projects/{workspace['project_id']}/tasks",
        201,
        headers=workspace["manager"],
        json=payload,
    )


def test_registration_login_profile_and_validation(client):
    user, admin = register(client, "Admin")
    assert "password_hash" not in user
    assert client.cookies.get("tf_refresh")
    assert call(client, "GET", "/users/me", 200, headers=admin)["email"] == "admin@example.test"
    updated = call(client, "PATCH", "/users/me", 200, headers=admin, json={"name": "New name"})
    assert updated["name"] == "New name"
    call(
        client,
        "POST",
        "/auth/register",
        409,
        json={"name": "Other", "email": "ADMIN@example.test", "password": PASSWORD},
    )
    invalid = call(
        client, "POST", "/auth/register", 422, json={"name": "", "email": "bad", "password": "weak"}
    )
    assert {item["loc"][-1] for item in invalid["detail"]} == {"name", "email", "password"}
    assert "weak" not in str(invalid)
    for email in ("admin@example.test", "missing@example.test"):
        call(client, "POST", "/auth/login", 401, json={"email": email, "password": "wrong-password"})
    response = client.post(API + "/auth/login", json={"email": "ADMIN@example.test", "password": PASSWORD})
    assert response.status_code == 200
    assert "HttpOnly" in response.headers["Set-Cookie"]
    assert "SameSite=strict" in response.headers["Set-Cookie"]
    assert "tf_refresh" not in response.json()
    call(client, "GET", "/users/me", 401)


def test_refresh_csrf_replay_logout_and_expired_access(client):
    from app.core import settings

    user, _ = register(client, "Rotator")
    token = client.cookies.get("tf_refresh")
    call(client, "POST", "/auth/refresh", 403)
    call(client, "POST", "/auth/refresh", 403, headers={**ORIGIN_HEADERS, "Origin": "https://elsewhere.test"})
    rotated = call(client, "POST", "/auth/refresh", 200, headers=ORIGIN_HEADERS)
    next_cookie = client.cookies.get("tf_refresh")
    assert next_cookie != token
    assert rotated["user"]["id"] == user["id"]
    call(client, "POST", "/auth/refresh", 401, headers={**ORIGIN_HEADERS, "Cookie": f"tf_refresh={token}"})
    call(
        client,
        "POST",
        "/auth/refresh",
        401,
        headers={**ORIGIN_HEADERS, "Cookie": f"tf_refresh={next_cookie}"},
    )
    call(client, "POST", "/auth/login", 200, json={"email": user["email"], "password": PASSWORD})
    latest = client.cookies.get("tf_refresh")
    call(client, "POST", "/auth/logout", 204, headers=ORIGIN_HEADERS)
    call(client, "POST", "/auth/refresh", 401, headers={**ORIGIN_HEADERS, "Cookie": f"tf_refresh={latest}"})
    call(client, "POST", "/auth/refresh", 401, headers=ORIGIN_HEADERS)
    expired = jwt.encode(
        {"sub": str(user["id"]), "iss": "teamflow", "exp": datetime.now(UTC) - timedelta(minutes=1)},
        settings.jwt_secret,
        algorithm="HS256",
    )
    call(client, "GET", "/workspaces", 401, headers={"Authorization": f"Bearer {expired}"})


def test_expired_refresh(client):
    from app.core import SessionLocal, now
    from app.models import RefreshToken

    register(client, "Expired")
    with SessionLocal.begin() as db:
        db.get(RefreshToken, 1).expires_at = now() - timedelta(seconds=1)
    call(client, "POST", "/auth/refresh", 401, headers=ORIGIN_HEADERS)


def test_workspace_members_invites_and_roles(client, workspace):
    wid = workspace["workspace_id"]
    admin = workspace["admin"]
    dev = workspace["developer"]
    outsider = workspace["outsider"]
    assert call(client, "GET", "/workspaces", 200, headers=outsider) == []
    assert call(client, "GET", "/workspaces", 200, headers=dev)[0]["role"] == "developer"
    call(client, "GET", f"/workspaces/{wid}/members", 404, headers=outsider)
    assert len(call(client, "GET", f"/workspaces/{wid}/members", 200, headers=admin)) == 3
    call(client, "POST", f"/workspaces/{wid}/invitations", 403, json={"role": "manager"}, headers=dev)
    call(client, "POST", "/workspaces/join", 400, json={"token": "not-a-valid-token-xxx"}, headers=outsider)
    token = invite(client, wid, admin, "developer", outsider)
    call(client, "POST", "/workspaces/join", 400, json={"token": token}, headers=outsider)
    duplicate = call(
        client, "POST", f"/workspaces/{wid}/invitations", 201, json={"role": "developer"}, headers=admin
    )
    raw = parse_qs(urlsplit(duplicate["url"]).query)["token"][0]
    call(client, "POST", "/workspaces/join", 409, json={"token": raw}, headers=dev)
    call(client, "PATCH", f"/workspaces/{wid}", 403, json={"name": "Rename attempt"}, headers=dev)
    assert (
        call(client, "PATCH", f"/workspaces/{wid}", 200, json={"name": "Renamed"}, headers=admin)["name"]
        == "Renamed"
    )
    uid = workspace["developer_id"]
    call(client, "PATCH", f"/workspaces/{wid}/members/{uid}", 403, json={"role": "admin"}, headers=dev)
    call(client, "PATCH", f"/workspaces/{wid}/members/{uid}", 200, json={"role": "manager"}, headers=admin)
    call(
        client,
        "PATCH",
        f"/workspaces/{wid}/members/{workspace['manager_id']}",
        409,
        json={"role": "developer"},
        headers=admin,
    )
    call(client, "DELETE", f"/workspaces/{wid}/members/{workspace['admin_id']}", 400, headers=admin)
    issue = create_task(client, workspace)
    call(client, "DELETE", f"/workspaces/{wid}/members/{uid}", 204, headers=admin)
    assert call(client, "GET", f"/tasks/{issue['id']}", 200, headers=admin)["assignee_id"] is None
    call(client, "GET", f"/tasks/{issue['id']}", 404, headers=dev)


def test_project_management_and_isolation(client, workspace):
    wid, pid = workspace["workspace_id"], workspace["project_id"]
    admin, developer, outsider = workspace["admin"], workspace["developer"], workspace["outsider"]
    projects = f"/projects?workspace_id={wid}"
    call(client, "GET", projects, 404, headers=outsider)
    call(client, "POST", projects, 403, json={"name": "Forbidden"}, headers=developer)
    call(
        client,
        "POST",
        projects,
        400,
        headers=admin,
        json={"name": "Bad dates", "start_date": "2030-05-01", "deadline": "2030-04-01"},
    )
    call(
        client,
        "POST",
        projects,
        400,
        headers=admin,
        json={"name": "Invalid manager", "manager_id": workspace["developer_id"]},
    )
    other = call(client, "POST", projects, 201, headers=admin, json={"name": "Internal"})
    call(client, "GET", f"/projects/{other['id']}", 404, headers=developer)
    assert len(call(client, "GET", projects, 200, headers=developer)) == 1
    member_path = f"/projects/{other['id']}/members"
    call(client, "POST", f"{member_path}/{workspace['developer_id']}", 204, headers=admin)
    assert workspace["developer_id"] in call(client, "GET", member_path, 200, headers=developer)
    call(client, "DELETE", f"{member_path}/{workspace['developer_id']}", 204, headers=admin)
    call(client, "GET", f"/projects/{other['id']}", 404, headers=developer)
    create_task(client, workspace)
    call(client, "DELETE", f"/projects/{pid}/members/{workspace['developer_id']}", 409, headers=admin)
    result = call(client, "PATCH", f"/projects/{pid}", 200, headers=admin, json={"status": "Archived"})
    assert result["status"] == "Archived"
    call(client, "POST", f"/projects/{pid}/tasks", 409, headers=admin, json={"title": "Archived task"})


def test_issue_permissions_transitions_and_activity(client, workspace):
    pid = workspace["project_id"]
    assignment_path = f"/projects/{pid}/tasks"
    dev, manager = workspace["developer"], workspace["manager"]
    call(
        client,
        "POST",
        assignment_path,
        400,
        headers=manager,
        json={"title": "Invalid assignment", "assignee_id": 1234},
    )
    call(client, "POST", assignment_path, 403, headers=dev, json={"title": "Plain task"})
    bug = call(client, "POST", assignment_path, 201, headers=dev, json={"title": "Report bug", "type": "Bug"})
    call(client, "GET", f"/tasks/{bug['id']}", 200, headers=dev)
    call(client, "PATCH", f"/tasks/{bug['id']}", 403, headers=dev, json={"status": "Completed"})
    issue = create_task(client, workspace, priority="High", status="To Do")
    path = f"/tasks/{issue['id']}"
    assert issue["issue_id"].startswith("TF-")
    call(client, "GET", path, 404, headers=workspace["outsider"])
    call(client, "PATCH", path, 422, headers=manager, json={"status": "Invalid", "effort": -1})
    call(client, "PATCH", path, 403, headers=dev, json={"priority": "Critical"})
    call(client, "PATCH", path, 200, headers=dev, json={"status": "In Progress"})
    call(client, "PATCH", path, 200, headers=dev, json={"status": "In Review", "description": "Ready"})
    finished = call(client, "PATCH", path, 200, headers=dev, json={"status": "Completed"})
    assert finished["completed_at"]
    reopened = call(client, "PATCH", path, 200, headers=dev, json={"status": "To Do"})
    assert reopened["completed_at"] is None
    rows = call(client, "GET", path + "/activity", 200, headers=manager)
    assert {"actor": "Developer", "previous": "Completed", "current": "To Do"}.items() <= rows[0].items()
    call(client, "DELETE", path, 403, headers=dev)
    call(client, "DELETE", path, 204, headers=manager)
    call(client, "GET", path, 404, headers=manager)


def test_board_order_filters_search_labels_and_pagination(client, workspace):
    wid = workspace["workspace_id"]
    manager = workspace["manager"]
    first = create_task(client, workspace, title="Fix login flow", type="Bug", status="In Progress")
    second = create_task(client, workspace, title="Create account docs", status="To Do")
    third = create_task(client, workspace, title="Fix drag ordering", type="Bug", status="To Do")
    label = call(client, "POST", f"/labels?workspace_id={wid}", 201, headers=manager, json={"name": "UI"})
    call(client, "POST", f"/labels?workspace_id={wid}", 409, headers=manager, json={"name": "UI"})
    assert call(client, "GET", f"/labels?workspace_id={wid}", 200, headers=manager)[0]["name"] == "UI"
    call(client, "PATCH", f"/tasks/{third['id']}", 400, headers=manager, json={"label_ids": [99100]})
    changed = call(
        client,
        "PATCH",
        f"/tasks/{third['id']}",
        200,
        headers=manager,
        json={"before_id": second["id"], "label_ids": [label["id"]]},
    )
    assert changed["labels"] == ["UI"]
    query = f"/tasks?workspace_id={wid}"
    assert [
        row["id"] for row in call(client, "GET", query + "&status=To+Do", 200, headers=manager)["items"]
    ] == [third["id"], second["id"]]
    results = call(client, "GET", query + "&type=Bug&search=fix&limit=1&page=2", 200, headers=manager)
    assert results["total"] == 2 and len(results["items"]) == 1
    assert call(client, "GET", query + f"&search={first['issue_id']}", 200, headers=manager)["total"] == 1
    assert call(client, "GET", query + f"&label_id={label['id']}", 200, headers=manager)["total"] == 1
    assert call(client, "GET", query + "&mine=true", 200, headers=workspace["developer"])["total"] == 3
    call(client, "PATCH", f"/tasks/{first['id']}", 400, headers=manager, json={"before_id": second["id"]})
    call(client, "GET", query + "&limit=201", 422, headers=manager)


def test_comments_mentions_and_notification_access(client, workspace):
    item = create_task(client, workspace)
    tid, wid = item["id"], workspace["workspace_id"]
    dev, manager = workspace["developer"], workspace["manager"]
    comments = f"/tasks/{tid}/comments"
    comment = call(
        client,
        "POST",
        comments,
        201,
        headers=dev,
        json={"body": "Ready for @manager@example.test. Ignore @outsider@example.test."},
    )
    assert comment["author"] == "Developer"
    assert len(call(client, "GET", comments, 200, headers=manager)) == 1
    path = f"/comments/{comment['id']}"
    call(client, "PATCH", path, 403, headers=manager, json={"body": "Not mine"})
    call(client, "PATCH", path, 200, headers=dev, json={"body": "Updated"})
    call(client, "DELETE", path, 204, headers=workspace["admin"])
    assert call(client, "GET", comments, 200, headers=dev) == []
    mention = call(client, "GET", f"/notifications?workspace_id={wid}", 200, headers=manager)[0]
    assert "mentioned you" in mention["message"]
    assert call(client, "GET", "/notifications", 200, headers=workspace["outsider"]) == []
    assignment = call(client, "GET", "/notifications", 200, headers=dev)[0]
    assert "assigned" in assignment["message"] and not assignment["read"]
    call(client, "PATCH", f"/notifications/{assignment['id']}", 404, headers=manager)
    notification = call(client, "PATCH", f"/notifications/{assignment['id']}", 200, headers=dev)
    assert notification["read"]
    assert (
        call(client, "PATCH", f"/notifications/{assignment['id']}?read=false", 200, headers=dev)["read"]
        is False
    )


def test_analytics_and_deadline_reminders(client, workspace):
    from app.services import deadline_reminders

    today = datetime.now(UTC).date()
    urgent = create_task(
        client,
        workspace,
        title="Broken export",
        priority="Critical",
        due_date=(today - timedelta(days=1)).isoformat(),
    )
    pending = create_task(client, workspace, title="Prepare tests", due_date=today.isoformat())
    done = create_task(client, workspace, status="Completed", assignee_id=None)
    wid, pid = workspace["workspace_id"], workspace["project_id"]
    admin, dev = workspace["admin"], workspace["developer"]
    query = f"/analytics?workspace_id={wid}"
    metrics = call(client, "GET", query, 200, headers=admin)
    expected = {
        "projects": 1,
        "active_projects": 1,
        "total": 3,
        "completed": 1,
        "pending": 2,
        "overdue": 1,
        "critical": 1,
        "completion": 33,
    }
    assert expected.items() <= metrics.items()
    assert metrics["overdue_tasks"][0]["id"] == urgent["id"]
    assert metrics["upcoming_tasks"][0]["id"] == pending["id"]
    assert metrics["recently_completed"][0]["id"] == done["id"]
    assert metrics["workload"] == {"Developer": 2}
    assert metrics["trend"][-1]["value"] == 1
    assert call(client, "GET", query + "&mine=true", 200, headers=dev)["total"] == 2
    assert call(client, "GET", query + f"&project_id={pid}", 200, headers=admin)["total"] == 3
    call(client, "GET", query, 404, headers=workspace["outsider"])
    for _ in range(2):
        deadline_reminders()
    rows = call(client, "GET", "/notifications", 200, headers=dev)
    assert sum("is due" in row["message"] for row in rows) == 1


def test_project_deadline_precedes_task_deadline_validation(client, workspace):
    pid = workspace["project_id"]
    start = date(2030, 1, 2)
    call(
        client,
        "PATCH",
        f"/projects/{pid}",
        200,
        headers=workspace["manager"],
        json={"start_date": start.isoformat()},
    )
    call(
        client,
        "POST",
        f"/projects/{pid}/tasks",
        400,
        headers=workspace["manager"],
        json={"title": "Impossible due date", "due_date": "2030-01-01"},
    )


def test_issue_identifiers_are_unique_across_concurrent_writes(client, workspace):
    def make_issue(number):
        return create_task(client, workspace, title=f"Concurrent issue {number}")["issue_id"]

    with ThreadPoolExecutor(max_workers=4) as workers:
        identifiers = list(workers.map(make_issue, range(8)))
    assert len(set(identifiers)) == 8
    assert call(client, "GET", "/health", 200) == {"status": "ok"}


def test_labeled_reassignment_and_status_updates_notify_assignee(client, workspace):
    wid, pid = workspace["workspace_id"], workspace["project_id"]
    manager, admin = workspace["manager"], workspace["admin"]
    target, target_headers = register(client, "Replacement")
    invite(client, wid, admin, "developer", target_headers)
    issue = create_task(client, workspace, status="To Do")
    path = f"/tasks/{issue['id']}"
    call(client, "PATCH", path, 400, headers=manager, json={"assignee_id": target["id"]})
    call(client, "POST", f"/projects/{pid}/members/{target['id']}", 204, headers=manager)
    label = call(
        client, "POST", f"/labels?workspace_id={wid}", 201, headers=manager, json={"name": "Frontend"}
    )
    changed = call(
        client,
        "PATCH",
        path,
        200,
        headers=manager,
        json={"assignee_id": target["id"], "label_ids": [label["id"]]},
    )
    assert changed["assignee_id"] == target["id"] and changed["labels"] == ["Frontend"]
    notifications = call(client, "GET", f"/notifications?workspace_id={wid}", 200, headers=target_headers)
    assert len(notifications) == 1 and issue["issue_id"] in notifications[0]["message"]
    call(client, "PATCH", path, 200, headers=manager, json={"status": "In Progress", "label_ids": []})
    notifications = call(client, "GET", f"/notifications?workspace_id={wid}", 200, headers=target_headers)
    assert len(notifications) == 2 and "In Progress" in notifications[0]["message"]
    call(client, "PATCH", path, 200, headers=manager, json={"status": "In Progress", "label_ids": []})
    assert len(call(client, "GET", f"/notifications?workspace_id={wid}", 200, headers=target_headers)) == 2


def test_authentication_validation_requests_are_rate_limited(client):
    for _ in range(30):
        call(client, "POST", "/auth/login", 422, json={})
    call(client, "POST", "/auth/login", 429, json={})


def test_production_disables_existing_demo_sessions_and_sets_secure_cookie(client, monkeypatch):
    from app.core import settings

    demo = {"email": "demo@teamflow.test", "password": PASSWORD}
    data = call(client, "POST", "/auth/register", 201, json={"name": "Demo account", **demo})
    demo_bearer = {"Authorization": "Bearer " + data["access_token"]}
    _, regular_headers = register(client, "Regular")
    monkeypatch.setattr(settings, "app_env", "production")

    call(client, "GET", "/users/me", 401, headers=demo_bearer)
    call(client, "POST", "/auth/login", 401, json=demo)
    call(
        client,
        "POST",
        "/auth/register",
        400,
        json={"name": "Second demo", "email": "second@teamflow.test", "password": PASSWORD},
    )
    call(client, "GET", "/users/me", 200, headers=regular_headers)
    response = client.post(API + "/auth/login", json={"email": "regular@example.test", "password": PASSWORD})
    assert response.status_code == 200
    assert "Secure" in response.headers["Set-Cookie"]
