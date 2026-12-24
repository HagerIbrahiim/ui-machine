# Files for the image, already on this PC

Optional. With a slow connection, put `android-all-instrumented-<version>.jar` here before building the image, and
it is not downloaded. The version is `ANDROID_ALL` in the Dockerfile. A PC that has run Robolectric has it under
`~/.m2/repository/org/robolectric/android-all-instrumented/<version>/`. The checksum is checked, and git ignores it.
