package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"model-building/backend/internal/auth"
	"model-building/backend/internal/store"
)

const origin = "http://localhost:3000"

func init() { auth.Iterations = 1000 }

func newTestServer(t *testing.T, edit ...func(*Config)) *Server {
	t.Helper()
	st, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	cfg := Config{PublicURL: origin, AdminEmail: "admin@example.se", SessionTTL: 24 * time.Hour}
	for _, e := range edit {
		e(&cfg)
	}
	return New(st, cfg)
}

// client keeps cookies between requests, like a browser.
type client struct {
	t       *testing.T
	h       http.Handler
	cookies map[string]*http.Cookie
	ip      string
}

func newClient(t *testing.T, h http.Handler) *client {
	return &client{t: t, h: h, cookies: map[string]*http.Cookie{}, ip: "10.0.0.1"}
}

func (c *client) send(req *http.Request) *httptest.ResponseRecorder {
	req.RemoteAddr = c.ip + ":5555"
	for _, ck := range c.cookies {
		req.AddCookie(ck)
	}
	rec := httptest.NewRecorder()
	c.h.ServeHTTP(rec, req)
	for _, ck := range rec.Result().Cookies() {
		if ck.MaxAge < 0 || ck.Value == "" {
			delete(c.cookies, ck.Name)
		} else {
			c.cookies[ck.Name] = ck
		}
	}
	return rec
}

func (c *client) do(method, path string, body any) *httptest.ResponseRecorder {
	c.t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if s, ok := body.(string); ok {
			buf.WriteString(s)
		} else if err := json.NewEncoder(&buf).Encode(body); err != nil {
			c.t.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if method != http.MethodGet {
		req.Header.Set("Origin", origin)
	}
	return c.send(req)
}

func decode[T any](t *testing.T, rec *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatalf("bad JSON %q: %v", rec.Body.String(), err)
	}
	return v
}

func expect(t *testing.T, rec *httptest.ResponseRecorder, status int) {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("want status %d, got %d: %s", status, rec.Code, rec.Body.String())
	}
}

func expectError(t *testing.T, rec *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	expect(t, rec, status)
	if got := decode[apiError](t, rec).Error; got != code {
		t.Fatalf("want error %q, got %q", code, got)
	}
}

const pw = "ett bra lösenord"

func signupAdmin(t *testing.T, srv *Server) *client {
	t.Helper()
	c := newClient(t, srv)
	expect(t, c.do("POST", "/api/auth/signup", map[string]string{"email": "admin@example.se", "password": pw, "name": "Admin"}), 201)
	return c
}

func invite(t *testing.T, admin *client, email string) string {
	t.Helper()
	rec := admin.do("POST", "/api/admin/invites", map[string]string{"email": email})
	expect(t, rec, 201)
	res := decode[struct {
		Link string `json:"link"`
	}](t, rec)
	u, err := url.Parse(res.Link)
	if err != nil || !strings.HasPrefix(res.Link, origin+"/signup?invite=") {
		t.Fatalf("bad invite link %q", res.Link)
	}
	return u.Query().Get("invite")
}

func signupFriend(t *testing.T, srv *Server, admin *client, email string) *client {
	t.Helper()
	tok := invite(t, admin, email)
	c := newClient(t, srv)
	expect(t, c.do("POST", "/api/auth/signup", map[string]string{"email": email, "password": pw, "invite": tok}), 201)
	return c
}

func TestHealth(t *testing.T) {
	c := newClient(t, newTestServer(t))
	expect(t, c.do("GET", "/api/health", nil), 200)
}

func TestSignupNeedsInviteExceptAdmin(t *testing.T) {
	srv := newTestServer(t)
	c := newClient(t, srv)
	expectError(t, c.do("POST", "/api/auth/signup", map[string]string{"email": "someone@example.se", "password": pw}), 403, "invite_required")
	admin := signupAdmin(t, srv)
	me := decode[store.User](t, admin.do("GET", "/api/auth/me", nil))
	if !me.IsAdmin || me.Email != "admin@example.se" {
		t.Fatalf("admin: %+v", me)
	}
	friend := signupFriend(t, srv, admin, "friend@example.se")
	if decode[store.User](t, friend.do("GET", "/api/auth/me", nil)).IsAdmin {
		t.Fatal("an invited friend is not admin")
	}
	// an invite works once, and only for its own address
	tok := invite(t, admin, "other@example.se")
	expectError(t, newClient(t, srv).do("POST", "/api/auth/signup", map[string]string{"email": "wrong@example.se", "password": pw, "invite": tok}), 403, "invite_required")
	expect(t, newClient(t, srv).do("POST", "/api/auth/signup", map[string]string{"email": "other@example.se", "password": pw, "invite": tok}), 201)
	expectError(t, newClient(t, srv).do("POST", "/api/auth/signup", map[string]string{"email": "other@example.se", "password": pw, "invite": tok}), 403, "invite_required")
}

func TestLoginLogout(t *testing.T) {
	srv := newTestServer(t)
	signupAdmin(t, srv)
	c := newClient(t, srv)
	expectError(t, c.do("POST", "/api/auth/login", map[string]string{"email": "admin@example.se", "password": "wrong password!"}), 401, "invalid_credentials")
	expect(t, c.do("POST", "/api/auth/login", map[string]string{"email": "Admin@Example.se", "password": pw}), 200)
	expect(t, c.do("GET", "/api/auth/me", nil), 200)
	expect(t, c.do("POST", "/api/auth/logout", nil), 204)
	expectError(t, c.do("GET", "/api/auth/me", nil), 401, "unauthorized")
}

func TestOnlyAdminInvites(t *testing.T) {
	srv := newTestServer(t)
	admin := signupAdmin(t, srv)
	friend := signupFriend(t, srv, admin, "friend@example.se")
	expectError(t, friend.do("POST", "/api/admin/invites", map[string]string{"email": "x@example.se"}), 403, "forbidden")
	expectError(t, friend.do("GET", "/api/admin/invites", nil), 403, "forbidden")
}

func TestHouses(t *testing.T) {
	srv := newTestServer(t)
	c := signupAdmin(t, srv)
	h := decode[store.House](t, c.do("POST", "/api/houses", map[string]any{"name": "Villa", "data": map[string]any{"width": 12, "roofType": "hip"}}))
	if h.Name != "Villa" || h.Version != 1 || string(h.Data) != `{"roofType":"hip","width":12}` {
		t.Fatalf("created: %+v %s", h, h.Data)
	}
	list := decode[[]store.HouseSummary](t, c.do("GET", "/api/houses", nil))
	if len(list) != 1 || list[0].ID != h.ID {
		t.Fatalf("list: %+v", list)
	}
	// a save names the version it was made from; a save from an older one is refused
	up := decode[store.House](t, c.do("PATCH", "/api/houses/"+h.ID, map[string]any{"data": map[string]any{"width": 14}, "version": 1}))
	if up.Version != 2 || string(up.Data) != `{"width":14}` {
		t.Fatalf("updated: %+v %s", up, up.Data)
	}
	rec := c.do("PATCH", "/api/houses/"+h.ID, map[string]any{"name": "Old tab", "version": 1})
	expectError(t, rec, 409, "version_conflict")
	if decode[apiError](t, rec).Version != 2 {
		t.Fatal("the conflict tells the current version")
	}
	dup := decode[store.House](t, c.do("POST", "/api/houses/"+h.ID+"/duplicate", nil))
	if dup.Name != "Villa (copy)" || string(dup.Data) != `{"width":14}` {
		t.Fatalf("copy: %+v", dup)
	}
	expect(t, c.do("DELETE", "/api/houses/"+h.ID, nil), 204)
	expectError(t, c.do("GET", "/api/houses/"+h.ID, nil), 404, "not_found")
}

func TestHouseInputIsChecked(t *testing.T) {
	c := signupAdmin(t, newTestServer(t))
	expectError(t, c.do("POST", "/api/houses", map[string]any{"name": ""}), 400, "invalid_name")
	expectError(t, c.do("POST", "/api/houses", map[string]any{"data": []int{1}}), 400, "invalid_data")
	expectError(t, c.do("POST", "/api/houses", map[string]any{"thumbnail": "data:text/html;base64,PGI+"}), 400, "invalid_thumbnail")
	expect(t, c.do("POST", "/api/houses", map[string]any{"thumbnail": "data:image/png;base64,iVBORw0KGgo="}), 201)
}

func TestHousesArePrivate(t *testing.T) {
	srv := newTestServer(t)
	admin := signupAdmin(t, srv)
	friend := signupFriend(t, srv, admin, "friend@example.se")
	h := decode[store.House](t, admin.do("POST", "/api/houses", map[string]any{"name": "Mine"}))
	expectError(t, friend.do("GET", "/api/houses/"+h.ID, nil), 404, "not_found")
	expectError(t, friend.do("PATCH", "/api/houses/"+h.ID, map[string]any{"name": "Taken"}), 404, "not_found")
	expectError(t, friend.do("DELETE", "/api/houses/"+h.ID, nil), 404, "not_found")
	if list := decode[[]store.HouseSummary](t, friend.do("GET", "/api/houses", nil)); len(list) != 0 {
		t.Fatalf("friend sees %+v", list)
	}
	expectError(t, newClient(t, srv).do("GET", "/api/houses", nil), 401, "unauthorized")
}

func TestUserSettings(t *testing.T) {
	c := signupAdmin(t, newTestServer(t))
	if got := strings.TrimSpace(c.do("GET", "/api/settings", nil).Body.String()); got != "{}" {
		t.Fatalf("no settings yet: %s", got)
	}
	expect(t, c.do("PUT", "/api/settings", map[string]any{"bed": []int{256, 256}}), 200)
	if got := strings.TrimSpace(c.do("GET", "/api/settings", nil).Body.String()); got != `{"bed":[256,256]}` {
		t.Fatalf("settings: %s", got)
	}
	expectError(t, c.do("PUT", "/api/settings", "[1]"), 400, "invalid_data")
}

func TestOtherSitesCannotChangeThings(t *testing.T) {
	srv := newTestServer(t)
	c := signupAdmin(t, srv)
	req := httptest.NewRequest("POST", "/api/houses", strings.NewReader(`{"name":"x"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "https://evil.example")
	expectError(t, c.send(req), 403, "bad_origin")
}
