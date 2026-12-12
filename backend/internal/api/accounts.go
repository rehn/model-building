package api

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"model-building/backend/internal/auth"
	"model-building/backend/internal/store"
)

/* ---------- Email and password ---------- */

func (s *Server) signup(w http.ResponseWriter, r *http.Request) {
	if !s.signups.allow(clientIP(r, s.cfg.TrustProxy)) {
		writeError(w, http.StatusTooManyRequests, "too_many_attempts", "Too many sign-ups. Try again later.")
		return
	}
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Name     string `json:"name"`
		Invite   string `json:"invite"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	email, err := auth.NormalizeEmail(in.Email)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_email", "That email address doesn't look right.")
		return
	}
	if err := auth.ValidatePassword(in.Password); err != nil {
		writeError(w, http.StatusBadRequest, "weak_password", fmt.Sprintf("Use a password of %d to %d characters.", auth.MinPassword, auth.MaxPassword))
		return
	}
	name, ok := displayName(in.Name, email)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_name", "Use a name of up to 80 characters.")
		return
	}
	nu := store.NewUser{Email: email, Name: name}
	var inviteID int64
	if s.cfg.AdminEmail != "" && email == s.cfg.AdminEmail {
		nu.IsAdmin = true
	} else {
		inv, err := s.st.InviteByToken(r.Context(), auth.HashToken(in.Invite))
		if in.Invite == "" || err != nil || inv.Email != email {
			writeError(w, http.StatusForbidden, "invite_required", "You need an invite for this email address.")
			return
		}
		inviteID = inv.ID
	}
	if nu.PasswordHash, err = auth.HashPassword(in.Password); err != nil {
		internalError(w, err)
		return
	}
	u, err := s.st.CreateUser(r.Context(), nu, inviteID)
	switch {
	case errors.Is(err, store.ErrEmailTaken):
		writeError(w, http.StatusConflict, "email_taken", "There's already an account with that email. Log in instead.")
		return
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusForbidden, "invite_required", "That invite has already been used.")
		return
	case err != nil:
		internalError(w, err)
		return
	}
	if err := s.startSession(w, r, u); err != nil {
		internalError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, u)
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	email, _ := auth.NormalizeEmail(in.Email)
	key := clientIP(r, s.cfg.TrustProxy) + "|" + email
	if !s.logins.allow(key) {
		writeError(w, http.StatusTooManyRequests, "too_many_attempts", "Too many attempts. Wait 15 minutes and try again.")
		return
	}
	u, hash, err := s.st.UserByEmail(r.Context(), email)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		internalError(w, err)
		return
	}
	if err != nil || hash == "" {
		auth.CheckPassword(s.dummy, in.Password) // same work as a real check
		writeError(w, http.StatusUnauthorized, "invalid_credentials", "Wrong email or password.")
		return
	}
	if !auth.CheckPassword(hash, in.Password) {
		writeError(w, http.StatusUnauthorized, "invalid_credentials", "Wrong email or password.")
		return
	}
	s.logins.reset(key)
	if err := s.startSession(w, r, u); err != nil {
		internalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	if ck, err := r.Cookie(sessionCookie); err == nil && ck.Value != "" {
		if err := s.st.DeleteSession(r.Context(), auth.HashToken(ck.Value)); err != nil {
			internalError(w, err)
			return
		}
	}
	s.clearCookie(w, sessionCookie, "/")
	w.WriteHeader(http.StatusNoContent)
}

/* ---------- Invites ---------- */

// inviteInfo lets the sign-up page show which email an invite is for.
func (s *Server) inviteInfo(w http.ResponseWriter, r *http.Request) {
	inv, err := s.st.InviteByToken(r.Context(), auth.HashToken(r.PathValue("token")))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "This invite has expired or been used.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"email": inv.Email})
}

func (s *Server) listInvites(w http.ResponseWriter, r *http.Request, _ store.User) {
	list, err := s.st.ListInvites(r.Context())
	if err != nil {
		internalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (s *Server) createInvite(w http.ResponseWriter, r *http.Request, u store.User) {
	var in struct {
		Email string `json:"email"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	email, err := auth.NormalizeEmail(in.Email)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_email", "That email address doesn't look right.")
		return
	}
	if _, _, err := s.st.UserByEmail(r.Context(), email); err == nil {
		writeError(w, http.StatusConflict, "already_member", "That person already has an account.")
		return
	}
	token := auth.NewToken()
	inv, err := s.st.CreateInvite(r.Context(), email, auth.HashToken(token), u.ID, time.Now().Add(inviteTTL))
	if err != nil {
		internalError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"invite": inv,
		"link":   s.cfg.PublicURL + "/signup?invite=" + url.QueryEscape(token),
	})
}

func (s *Server) deleteInvite(w http.ResponseWriter, r *http.Request, _ store.User) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err == nil {
		err = s.st.DeleteInvite(r.Context(), id)
	}
	if err != nil {
		if errors.Is(err, store.ErrNotFound) || errors.Is(err, strconv.ErrSyntax) || errors.Is(err, strconv.ErrRange) {
			writeError(w, http.StatusNotFound, "not_found", "No such invite.")
			return
		}
		internalError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
