.PHONY: build test demo clean

BINARY_NAME=shand

build:
	go build -o $(BINARY_NAME) main.go

test:
	go test ./...

demo: build
	./demo.sh

demo-real: build
	./demo.sh --real

clean:
	rm -f $(BINARY_NAME)
	rm -f /tmp/shand_*.json
