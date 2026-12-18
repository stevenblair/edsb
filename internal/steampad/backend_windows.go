//go:build windows

package steampad

func nativeBackend() backend {
	return backend{
		list: Interfaces,
		open: func(path string) (rawSource, error) { return openRaw(path) },
	}
}
