# The agent box's only way out: an allow-list proxy that lets it reach Anthropic and nothing else.
FROM alpine:3.21
RUN apk add --no-cache tinyproxy
COPY v2/images/egress/tinyproxy.conf /etc/tinyproxy/tinyproxy.conf
COPY v2/images/egress/allow.txt /etc/tinyproxy/allow.txt
EXPOSE 3128
USER tinyproxy
CMD ["tinyproxy", "-d"]
