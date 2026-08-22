---
title: "JAVA 입력과 출력(Scanner, BufferedReader..)"
description: "알고리즘 문제를 풀다보면 입력을 받아서 정답을 출력하게 작성해야하는데 그때 사용할 수 있는 Scanner와 BufferedReader를 이용한 입출력을 정리해보려고 한다. 먼저 속도적인 면으로는 B…"
pubDate: 2020-12-17
category: "Java"
tags: ["BufferedReader", "BufferedWriter", "java", "Scanner", "Stream"]
tistoryId: "52"
originalUrl: "https://www-swpro-com.tistory.com/52"
---

알고리즘 문제를 풀다보면 입력을 받아서 정답을 출력하게 작성해야하는데 그때 사용할 수 있는 Scanner와 BufferedReader를 이용한 입출력을 정리해보려고 한다.

먼저 속도적인 면으로는 BufferedReader가 Scaaner에 비해 훨씬 빠른데, 보통 JAVA를 처음 접할떄 입력은 Scanner로 배우기 때문에 조금은 생소할수도 있다. 각설하고 코드로 확인해 보면 다음과 같이 사용할 수 있다.

```java
import java.io.*;
import java.util.Scanner;

public class Main {
    public static void main(String[] args) throws Exception {

        new Main().scanner();
        new Main().writer();
    }

    /**
     * BufferedReader와  BufferedWriter를 이용한 입출력
     * 속도면에서 장점이 있음
     * @throws Exception
     */
    public void writer() throws Exception {
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        String out2 = reader.readLine();
        BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(System.out));
        writer.write(out2);
        // writer.newLine(); // 줄바꿈
        // BufferedWriter는 출력이 종료되면 반드시 아래의 작업을 해줘야함, 안할시 메모리 누수발생
        writer.flush(); // writer에 남은데이터 모두출력
        writer.close(); // writer 닫기
    }

    /**
     * Scaner을 이용한 입력과 출력
     * 데이터 가공이 편리한 장점이있음
     */
    public void scanner() {
        Scanner sc = new Scanner(System.in);
        String out = sc.next();
        System.out.println(out);
    }
}
```

Scanner가 BufferedReader가 느린 이유는 여러가지 값검증을 하고있기 때문에 BufferedReader보다 느린건 당연하나, 값을 입력받아 사용할 때는 Scanner쪽이 더 유리하다. 허나 속도가 중요하다면 BufferedReader와 Writer을 사용하는 것이 좋아보인다. 또 위에 사용한 메소드 외에 내장된 여러가지 메소드가 있으나, 글 내용만 길어질 것 같아 아래 API문서를 참조하여 필요할 때 보는것도 좋을 것 같다.

[Scanner (Java Platform SE 7 ) Scans the next token of the input as a float. This method will throw InputMismatchException if the next token cannot be translated into a valid float value as described below. If the translation is successful, the scanner advances past the input that match docs.oracle.com](https://docs.oracle.com/javase/7/docs/api/java/util/Scanner.html)

[BufferedReader (Java Platform SE 7 ) Reads characters into a portion of an array. This method implements the general contract of the corresponding read method of the Reader class. As an additional convenience, it attempts to read as many characters as possible by repeatedly invoking the read docs.oracle.com](https://docs.oracle.com/javase/7/docs/api/java/io/BufferedReader.html)
