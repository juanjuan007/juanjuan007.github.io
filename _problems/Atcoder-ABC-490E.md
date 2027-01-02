---
layout: post
title: "ABC-490E-Buying in Bulk, Little by Little"
tags: ["Atcoder"]
---

> 20261230

[Atcoder ABC 490E](https://atcoder.jp/contests/abc490/tasks/abc490_e)

<br>

**題敘**

給定一個長度為 $N$ 的陣列 $A = {A_{1},A_{2},...,A_{n}}$。

每次可以選擇長度至多為 $K$ 的區間，將區間內的每個值 $-1$。

求最少要幾次可以使此陣列皆為 $0$。

$1 \leq K \leq N \leq 2\times 10^{5}$、$0 \leq A_{i} \leq 10^{9}$

<br>


**思路**

Code : 
```cpp
#include<bits/stdc++.h>
using namespace std;

#define int long long 

signed main(){
    ios::sync_with_stdio(0),cin.tie(0);
    
    int n,k; cin>>n>>k;
    vector<int>a(n);
    for(int i=0;i<n;i++) cin>>a[i];
    
    deque<array<int,2>>dq;
    int ans = 0;
    
    int nw = 0;
    
    for(int i=0;i<n;i++){
        while(!dq.empty() && dq.front()[0] <= i-k){ nw -= dq.front()[1]; dq.pop_front(); }
        
        if(nw < a[i]){
            dq.push_back(array<int,2>{i,a[i]-nw});  ans += a[i]-nw; nw = a[i];
        } 
        
        int x = nw - a[i];
        while(x > 0){
            int m = min(x,dq.front()[1]);
            dq.front()[1] -= m; x -= m;
            if(dq.front()[1]==0) dq.pop_front();
        }
        nw = a[i];
        
    }   
    
    cout<<ans;
    return(0);
}
```
