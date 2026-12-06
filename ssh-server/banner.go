package main

import (
	"os"
	"strings"
)

// maxBannerBytes caps the banner so a huge file cannot be pushed to every
// connecting client.
const maxBannerBytes = 4096

// readBanner returns the pre-auth SSH banner stored in path, or "" when the
// file is missing/empty. It is read on every connection so the text can be
// changed without restarting the service. The result always ends in CRLF
// as required by RFC 4252 §5.4.
func readBanner(path string) string {
	data, err := os.ReadFile(path)
	if err != nil || len(data) == 0 {
		return ""
	}
	if len(data) > maxBannerBytes {
		data = data[:maxBannerBytes]
	}
	s := strings.ReplaceAll(string(data), "\r\n", "\n")
	s = strings.TrimRight(s, "\n")
	if s == "" {
		return ""
	}
	return strings.ReplaceAll(s, "\n", "\r\n") + "\r\n"
}
